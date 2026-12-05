import type { VisualSample } from './VisualHealthProbe'
import { VISUAL_THRESHOLDS } from './VisualHealthProbe'
import type { MaterialStrategyId } from '../../visual/materialStrategy'
import {
  buildBenchmarkReport,
  rankSummaries,
  summarizeBenchmarkSession,
  type VisualBenchmarkReportMeta,
} from '../../visual/visualScoring'

export type BenchmarkScenario = 'standing' | 'slow-walk' | 'dive' | 'build' | 'custom'

export interface BenchmarkSession {
  id: string
  strategy: MaterialStrategyId
  scenario: BenchmarkScenario
  startedAt: string
  endedAt: string | null
  samples: VisualSample[]
}

export interface BenchmarkSummary {
  strategy: MaterialStrategyId
  strategyLabel: string
  scenario: BenchmarkScenario
  durationSec: number
  sampleCount: number
  fpsMean: number
  flickerMean: number
  flickerMax: number
  sharpnessMean: number
  sharpnessMin: number
  stationaryFlickerHits: number
  stationaryBlurHits: number
  frameJitterP95: number
  blockScreenPxMean: number | null
  score: number
}

export class VisualBenchmark {
  private session: BenchmarkSession | null = null
  private readonly history: BenchmarkSummary[] = []

  get active(): boolean {
    return this.session !== null && this.session.endedAt === null
  }

  start(strategy: MaterialStrategyId, scenario: BenchmarkScenario): void {
    this.session = {
      id: `vb_${Date.now()}`,
      strategy,
      scenario,
      startedAt: new Date().toISOString(),
      endedAt: null,
      samples: [],
    }
  }

  push(sample: VisualSample): void {
    if (!this.session || this.session.endedAt) return
    this.session.samples.push(sample)
  }

  stop(): BenchmarkSummary | null {
    if (!this.session) return null
    this.session.endedAt = new Date().toISOString()
    const summary = summarizeBenchmarkSession(this.session)
    this.history.push(summary)
    this.session = null
    return summary
  }

  summaries(): readonly BenchmarkSummary[] {
    return this.history
  }

  rank(): BenchmarkSummary[] {
    return rankSummaries(this.history)
  }

  exportReport(meta?: Partial<VisualBenchmarkReportMeta>): Record<string, unknown> {
    const report = buildBenchmarkReport(
      {
        scene: meta?.scene ?? 'manual',
        strategy: this.history[0]?.strategy ?? 'vertex-color',
        strategyLabel: this.history[0]?.strategyLabel ?? 'manual',
        viewport: meta?.viewport ?? { width: 0, height: 0, dpr: 1 },
        durationSecPerScenario: meta?.durationSecPerScenario ?? 0,
        automated: meta?.automated ?? false,
        gitBranch: meta?.gitBranch,
        gitSha: meta?.gitSha,
      },
      this.history,
    )
    return { ...report, thresholds: VISUAL_THRESHOLDS }
  }
}