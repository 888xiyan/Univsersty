import type { WebGLRenderer } from 'three'
import { VisualBenchmark, type BenchmarkScenario } from './VisualBenchmark'
import {
  VisualHealthProbe,
  estimateBlockScreenPx,
  readRenderInfo,
  VISUAL_THRESHOLDS,
  type VisualSample,
} from './VisualHealthProbe'
import {
  MATERIAL_STRATEGIES,
  metaForStrategy,
  readMaterialStrategy,
  writeMaterialStrategy,
  type MaterialStrategyId,
} from '../../visual/materialStrategy'

export interface VisualTelemetryContext {
  cameraSpeedMps: () => number
  blockSizeM: () => number
  altitudeM: () => number
  fovDeg: number
}

export class VisualTelemetryHUD {
  readonly root: HTMLElement
  private readonly probe = new VisualHealthProbe()
  private readonly benchmark = new VisualBenchmark()
  private readonly lines: HTMLElement
  private readonly strategySelect: HTMLSelectElement
  private readonly scenarioSelect: HTMLSelectElement
  private visible = false
  private frameCounter = 0
  private lastSample: VisualSample | null = null
  private benchmarkFramesLeft = 0
  private lastSummaryText = ''
  private readonly sampleEvery = 6

  constructor(
    parent: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly renderer: WebGLRenderer,
    private readonly context: VisualTelemetryContext,
  ) {
    this.root = document.createElement('div')
    this.root.className = 'visual-telemetry'
    this.root.hidden = true
    this.root.innerHTML = `
      <header>
        <strong>视觉遥测 F8</strong>
        <button type="button" data-close>×</button>
      </header>
      <label>材质路线
        <select data-strategy></select>
      </label>
      <label>场景
        <select data-scenario>
          <option value="standing">静止站立 10s</option>
          <option value="slow-walk">慢走</option>
          <option value="dive">俯冲</option>
          <option value="build">建造视角</option>
        </select>
      </label>
      <pre data-lines>—</pre>
      <div class="boot-actions">
        <button type="button" data-run>采样 10s</button>
        <button type="button" data-export>导出 benchmark.json</button>
      </div>
      <p class="visual-telemetry-hint">静止时 flicker&gt;${VISUAL_THRESHOLDS.flickerStationaryPercent}% 或 sharpness&lt;${VISUAL_THRESHOLDS.sharpnessBaseline} 标红。</p>
    `
    this.lines = this.root.querySelector('[data-lines]')!
    this.strategySelect = this.root.querySelector('[data-strategy]')!
    this.scenarioSelect = this.root.querySelector('[data-scenario]')!
    for (const meta of MATERIAL_STRATEGIES) {
      const option = document.createElement('option')
      option.value = meta.id
      option.textContent = meta.label
      this.strategySelect.append(option)
    }
    this.strategySelect.value = readMaterialStrategy()
    this.strategySelect.addEventListener('change', () => {
      writeMaterialStrategy(this.strategySelect.value as MaterialStrategyId)
    })
    this.root.querySelector('[data-close]')?.addEventListener('click', () => this.toggle(false))
    this.root.querySelector('[data-run]')?.addEventListener('click', () => this.startBenchmark(10))
    this.root.querySelector('[data-export]')?.addEventListener('click', () => this.downloadReport())
    parent.append(this.root)
  }

  toggle(force?: boolean): void {
    this.visible = force ?? !this.visible
    this.root.hidden = !this.visible
  }

  isOpen(): boolean {
    return this.visible
  }

  onFrame(frameMs: number): void {
    if (!this.visible && this.benchmarkFramesLeft <= 0) return
    this.frameCounter++
    if (this.frameCounter % this.sampleEvery !== 0) return

    const renderInfo = readRenderInfo(this.renderer)
    const alt = this.context.altitudeM()
    const blockPx =
      this.context.blockSizeM() > 0 && alt > 0
        ? estimateBlockScreenPx(this.context.blockSizeM(), alt, this.context.fovDeg, this.canvas.clientHeight)
        : null

    const sample = this.probe.sample(this.canvas, this.context.cameraSpeedMps(), frameMs, renderInfo, blockPx)
    this.lastSample = sample
    if (this.benchmark.active) this.benchmark.push(sample)

    if (this.visible) this.renderLines(sample)

    if (this.benchmarkFramesLeft > 0) {
      this.benchmarkFramesLeft -= this.sampleEvery
      if (this.benchmarkFramesLeft <= 0) {
        const summary = this.benchmark.stop()
        if (summary) {
          this.lastSummaryText = `完成 · 得分 ${summary.score} · flicker̄ ${summary.flickerMean}% · sharp̄ ${summary.sharpnessMean}`
          if (this.visible && this.lastSample) this.renderLines(this.lastSample)
        }
      }
    }
  }

  startBenchmark(seconds: number): void {
    const strategy = this.strategySelect.value as MaterialStrategyId
    const scenario = this.scenarioSelect.value as BenchmarkScenario
    this.benchmark.start(strategy, scenario)
    const frames = Math.ceil((seconds * 1000) / (1000 / 60)) * this.sampleEvery
    this.benchmarkFramesLeft = frames
    this.lastSummaryText = `采样中… ${seconds}s · ${metaForStrategy(strategy).label}`
    this.toggle(true)
  }

  last(): VisualSample | null {
    return this.lastSample
  }

  dispose(): void {
    this.root.remove()
  }

  private renderLines(sample: VisualSample): void {
    const flickerClass = sample.stationaryFlicker ? 'bad' : ''
    const blurClass = sample.stationaryBlur ? 'bad' : ''
    this.lines.innerHTML = [
      this.lastSummaryText,
      `路线 ${this.strategySelect.selectedOptions[0]?.textContent ?? '—'}`,
      `fps≈${sample.frameMs > 0 ? (1000 / sample.frameMs).toFixed(0) : '—'} · frame ${sample.frameMs}ms · jitter ${sample.frameJitterMs}ms`,
      `flicker <span class="${flickerClass}">${sample.flickerRatePercent}%</span> · sharp <span class="${blurClass}">${sample.sharpnessScore}</span>`,
      `DPR ${sample.effectiveDpr} · block≈${sample.voxelBlockScreenPx ?? '—'}px · speed ${sample.cameraSpeedMps} m/s`,
      `draw ${sample.renderCalls} · tris ${sample.renderTriangles}`,
    ].join('\n')
  }

  private downloadReport(): void {
    const payload = this.benchmark.exportReport()
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `visual-benchmark-${Date.now()}.json`
    link.click()
    URL.revokeObjectURL(url)
  }
}