import type { WebGLRenderer } from 'three'
import { VisualHealthProbe, estimateBlockScreenPx, readRenderInfo } from '../app/feedback/VisualHealthProbe'
import type { BenchmarkScenario, BenchmarkSummary } from '../app/feedback/VisualBenchmark'
import { metaForStrategy, writeMaterialStrategy } from './materialStrategy'
import {
  benchAltitudeM,
  benchCameraSpeedMps,
  resetBenchAutomation,
  tickBenchAutomation,
  type IoBenchAutomationContext,
} from './benchAutomation'
import {
  buildBenchmarkReport,
  summarizeBenchmarkSession,
  type VisualBenchmarkReport,
  type VisualBenchmarkReportMeta,
} from './visualScoring'
import { publishBenchState, type VisualBenchRunConfig } from './visualBenchConfig'
import { Vec3 } from '../core/math64'

export interface VisualBenchRunnerHooks {
  getBlockSizeM: () => number
  getFovDeg: () => number
  automation: IoBenchAutomationContext
  scene: string
}

export class VisualBenchRunner {
  private readonly probe = new VisualHealthProbe()
  private readonly summaries: BenchmarkSummary[] = []
  private running = false
  private scenarioIndex = 0
  private scenarioElapsed = 0
  private scenarioWarmupLeft = 0
  private frameCounter = 0
  private prevCamera = new Vec3()
  private prevCameraValid = false
  private lastFrameMs = 16.67
  private currentScenario: BenchmarkScenario | null = null
  private activeSamples: import('../app/feedback/VisualHealthProbe').VisualSample[] = []

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly renderer: WebGLRenderer,
    private readonly config: VisualBenchRunConfig,
    private readonly hooks: VisualBenchRunnerHooks,
  ) {}

  get isRunning(): boolean {
    return this.running
  }

  start(): void {
    if (this.running) return
    writeMaterialStrategy(this.config.strategy)
    this.running = true
    this.scenarioIndex = 0
    this.summaries.length = 0
    this.beginScenario(this.config.scenarios[0]!)
    publishBenchState({
      status: 'running',
      progress: { scenario: this.currentScenario, index: 0, total: this.config.scenarios.length, elapsedSec: 0 },
      report: null,
      error: null,
    })
  }

  /** 渲染前：驱动相机与场景自动化。 */
  tickBeforeRender(dtSec: number): void {
    if (!this.running || !this.currentScenario) return
    this.scenarioElapsed += dtSec
    if (this.scenarioWarmupLeft > 0) {
      this.scenarioWarmupLeft = Math.max(0, this.scenarioWarmupLeft - dtSec)
    }
    tickBenchAutomation(this.currentScenario, this.scenarioElapsed, this.hooks.automation)
    publishBenchState({
      status: 'running',
      progress: {
        scenario: this.currentScenario,
        index: this.scenarioIndex,
        total: this.config.scenarios.length,
        elapsedSec: Number(this.scenarioElapsed.toFixed(2)),
      },
      report: null,
      error: null,
    })
  }

  /** 渲染后：探针采样与会话切换。 */
  sampleAfterRender(dtSec: number): VisualBenchmarkReport | null {
    if (!this.running || !this.currentScenario) return null

    const frameMs = dtSec * 1000
    this.lastFrameMs = frameMs
  if (this.scenarioWarmupLeft > 0) {
      this.prevCamera.copy(this.hooks.automation.cameraPos)
      this.prevCameraValid = true
      return null
    }

    const speed = benchCameraSpeedMps(
      this.prevCameraValid ? this.prevCamera : null,
      this.hooks.automation.cameraPos,
      dtSec,
    )
    this.prevCamera.copy(this.hooks.automation.cameraPos)
    this.prevCameraValid = true

    this.frameCounter++
    if (this.frameCounter % this.config.sampleEveryFrames === 0) {
      const alt = benchAltitudeM(this.hooks.automation.body, this.hooks.automation.cameraPos)
      const blockM = this.hooks.getBlockSizeM()
      const blockPx =
        blockM > 0 && alt > 0
          ? estimateBlockScreenPx(blockM, alt, this.hooks.getFovDeg(), this.canvas.clientHeight)
          : null
      const sample = this.probe.sample(this.canvas, speed, frameMs, readRenderInfo(this.renderer), blockPx)
      this.activeSamples.push(sample)
    }

    if (this.scenarioElapsed >= this.config.durationSecPerScenario) {
      return this.finishScenario()
    }
    return null
  }

  private beginScenario(scenario: BenchmarkScenario): void {
    this.currentScenario = scenario
    this.scenarioElapsed = 0
    this.scenarioWarmupLeft = this.config.warmupSec
    this.frameCounter = 0
    this.activeSamples = []
    this.prevCameraValid = false
    resetBenchAutomation(this.hooks.automation)
  }

  private finishScenario(): VisualBenchmarkReport | null {
    const summary = summarizeBenchmarkSession({
      id: `auto_${Date.now()}`,
      strategy: this.config.strategy,
      scenario: this.currentScenario!,
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      samples: this.activeSamples,
    })
    this.summaries.push(summary)

    this.scenarioIndex++
    if (this.scenarioIndex < this.config.scenarios.length) {
      this.beginScenario(this.config.scenarios[this.scenarioIndex]!)
      return null
    }

    this.running = false
    const meta: VisualBenchmarkReportMeta = {
      scene: this.hooks.scene,
      strategy: this.config.strategy,
      strategyLabel: metaForStrategy(this.config.strategy).label,
      viewport: {
        width: this.canvas.clientWidth,
        height: this.canvas.clientHeight,
        dpr: this.canvas.width / Math.max(1, this.canvas.clientWidth),
      },
      durationSecPerScenario: this.config.durationSecPerScenario,
      automated: this.config.automated,
    }
    const report = buildBenchmarkReport(meta, this.summaries)
    publishBenchState({
      status: 'done',
      progress: {
        scenario: null,
        index: this.config.scenarios.length,
        total: this.config.scenarios.length,
        elapsedSec: this.config.durationSecPerScenario,
      },
      report,
      error: null,
    })
    return report
  }

  fail(message: string): void {
    this.running = false
    publishBenchState({
      status: 'error',
      progress: { scenario: this.currentScenario, index: this.scenarioIndex, total: this.config.scenarios.length, elapsedSec: 0 },
      report: null,
      error: message,
    })
  }
}