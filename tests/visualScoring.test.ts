import { describe, expect, it } from 'vitest'
import type { VisualSample } from '../src/app/feedback/VisualHealthProbe'
import {
  aggregateStrategy,
  buildBenchmarkReport,
  checkHardGates,
  formatReportMarkdown,
  samplesToSummary,
  summarizeBenchmarkSession,
  weightedStrategyScore,
} from '../src/visual/visualScoring'
import type { BenchmarkSession } from '../src/app/feedback/VisualBenchmark'

function sample(partial: Partial<VisualSample>): VisualSample {
  return {
    flickerRatePercent: 0.1,
    sharpnessScore: 220,
    frameMs: 16.6,
    frameJitterMs: 1,
    cameraSpeedMps: 0,
    effectiveDpr: 1,
    voxelBlockScreenPx: 24,
    renderCalls: 40,
    renderTriangles: 12000,
    stationaryFlicker: false,
    stationaryBlur: false,
    ...partial,
  }
}

describe('visualScoring', () => {
  it('scores healthy stationary samples highly', () => {
    const summary = samplesToSummary(
      'vertex-color',
      'standing',
      Array.from({ length: 12 }, () => sample({ cameraSpeedMps: 0 })),
    )
    expect(summary.score).toBeGreaterThan(70)
    expect(checkHardGates(summary).passed).toBe(true)
  })

  it('flags stationary flicker in hard gates', () => {
    const summary = samplesToSummary(
      'vertex-color',
      'standing',
      Array.from({ length: 6 }, () =>
        sample({ stationaryFlicker: true, flickerRatePercent: 2, cameraSpeedMps: 0 }),
      ),
    )
    expect(summary.stationaryFlickerHits).toBe(6)
    expect(checkHardGates(summary).passed).toBe(false)
  })

  it('builds weighted aggregate across scenarios', () => {
    const summaries = [
      summarizeBenchmarkSession(session('standing', 90)),
      summarizeBenchmarkSession(session('slow-walk', 80)),
      summarizeBenchmarkSession(session('dive', 70)),
      summarizeBenchmarkSession(session('build', 60)),
    ]
    const aggregate = aggregateStrategy('procedural-shader', summaries)
    expect(aggregate.weightedScore).toBeGreaterThan(60)
    expect(weightedStrategyScore(summaries)).toBe(aggregate.weightedScore)
  })

  it('renders markdown report header', () => {
    const report = buildBenchmarkReport(
      {
        scene: 'scene/io',
        strategy: 'vertex-color',
        strategyLabel: 'A · 顶点色',
        viewport: { width: 1920, height: 1080, dpr: 1 },
        durationSecPerScenario: 10,
        automated: true,
      },
      [samplesToSummary('vertex-color', 'standing', [sample({})])],
    )
    const md = formatReportMarkdown(report)
    expect(md).toContain('视觉自动化基准报告')
    expect(md).toContain('加权得分')
  })
})

function session(scenario: BenchmarkSession['scenario'], scoreSeed: number): BenchmarkSession {
  const sharp = scoreSeed + 100
  return {
    id: 't',
    strategy: 'vertex-color',
    scenario,
    startedAt: new Date().toISOString(),
    endedAt: new Date().toISOString(),
    samples: [
      sample({
        sharpnessScore: sharp,
        frameMs: 16.6,
        flickerRatePercent: 0.1,
      }),
    ],
  }
}