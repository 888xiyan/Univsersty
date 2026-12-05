import type { VisualSample } from '../app/feedback/VisualHealthProbe'
import { VISUAL_THRESHOLDS } from '../app/feedback/VisualHealthProbe'
import type { BenchmarkScenario, BenchmarkSession, BenchmarkSummary } from '../app/feedback/VisualBenchmark'
import { metaForStrategy, type MaterialStrategyId } from './materialStrategy'

export const SCENARIO_WEIGHTS: Record<BenchmarkScenario, number> = {
  standing: 0.35,
  'slow-walk': 0.25,
  dive: 0.25,
  build: 0.15,
  custom: 0.1,
}

export interface HardGateResult {
  passed: boolean
  failures: string[]
}

export interface StrategyAggregate {
  strategy: MaterialStrategyId
  strategyLabel: string
  weightedScore: number
  summaries: BenchmarkSummary[]
  gates: HardGateResult
}

export interface VisualBenchmarkReportMeta {
  scene: string
  gitSha?: string
  gitBranch?: string
  strategy: MaterialStrategyId
  strategyLabel: string
  viewport: { width: number; height: number; dpr: number }
  durationSecPerScenario: number
  automated: boolean
}

export interface VisualBenchmarkReport {
  type: 'visual-benchmark-report'
  version: 2
  generatedAt: string
  meta: VisualBenchmarkReportMeta
  thresholds: typeof VISUAL_THRESHOLDS
  sessions: BenchmarkSummary[]
  ranked: BenchmarkSummary[]
  aggregate: StrategyAggregate
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  return sorted[idx]!
}

export function summarizeBenchmarkSession(session: BenchmarkSession): BenchmarkSummary {
  const samples = session.samples
  const durationSec = samples.length < 2 ? 0 : samples.reduce((sum, s) => sum + s.frameMs, 0) / 1000
  const fps = samples.map((s) => (s.frameMs > 0 ? 1000 / s.frameMs : 0))
  const flicker = samples.map((s) => s.flickerRatePercent)
  const sharp = samples.map((s) => s.sharpnessScore)
  const jitter = samples.map((s) => s.frameJitterMs)
  const blockPx = samples.map((s) => s.voxelBlockScreenPx).filter((v): v is number => v !== null && v > 0)

  const flickerMean = flicker.length ? flicker.reduce((a, b) => a + b, 0) / flicker.length : 0
  const flickerMax = flicker.length ? Math.max(...flicker) : 0
  const sharpnessMean = sharp.length ? sharp.reduce((a, b) => a + b, 0) / sharp.length : 0
  const sharpnessMin = sharp.length ? Math.min(...sharp) : 0
  const fpsMean = fps.length ? fps.reduce((a, b) => a + b, 0) / fps.length : 0

  const stationaryFlickerHits = samples.filter((s) => s.stationaryFlicker).length
  const stationaryBlurHits = samples.filter((s) => s.stationaryBlur).length
  const frameJitterP95 = percentile(jitter, 95)
  const blockScreenPxMean = blockPx.length ? blockPx.reduce((a, b) => a + b, 0) / blockPx.length : null

  let score = 100
  score -= stationaryFlickerHits * 8
  score -= stationaryBlurHits * 5
  score -= Math.max(0, flickerMean - 0.2) * 12
  score -= Math.max(0, VISUAL_THRESHOLDS.sharpnessBaseline - sharpnessMean) * 0.08
  score -= Math.max(0, 45 - fpsMean) * 0.6
  score -= Math.max(0, frameJitterP95 - VISUAL_THRESHOLDS.frameJitterMs) * 2
  if (blockScreenPxMean !== null && blockScreenPxMean < VISUAL_THRESHOLDS.minBlockScreenPx) {
    score -= (VISUAL_THRESHOLDS.minBlockScreenPx - blockScreenPxMean) * 0.5
  }
  score = Math.max(0, Math.min(100, Math.round(score)))

  return {
    strategy: session.strategy,
    strategyLabel: metaForStrategy(session.strategy).label,
    scenario: session.scenario,
    durationSec: Number(durationSec.toFixed(2)),
    sampleCount: samples.length,
    fpsMean: Number(fpsMean.toFixed(1)),
    flickerMean: Number(flickerMean.toFixed(3)),
    flickerMax: Number(flickerMax.toFixed(3)),
    sharpnessMean: Math.round(sharpnessMean),
    sharpnessMin,
    stationaryFlickerHits,
    stationaryBlurHits,
    frameJitterP95: Number(frameJitterP95.toFixed(2)),
    blockScreenPxMean: blockScreenPxMean !== null ? Number(blockScreenPxMean.toFixed(1)) : null,
    score,
  }
}

export function checkHardGates(summary: BenchmarkSummary): HardGateResult {
  const failures: string[] = []
  if (summary.stationaryFlickerHits > 3) {
    failures.push(`${summary.scenario}: 静止闪动超标 (${summary.stationaryFlickerHits} 次 > 3)`)
  }
  if (summary.fpsMean < 30) {
    failures.push(`${summary.scenario}: fps 均值过低 (${summary.fpsMean} < 30)`)
  }
  if (summary.scenario === 'dive' && summary.flickerMax > 2) {
    failures.push(`dive: 俯冲 flicker 峰值过高 (${summary.flickerMax}% > 2%)`)
  }
  return { passed: failures.length === 0, failures }
}

export function weightedStrategyScore(summaries: BenchmarkSummary[]): number {
  if (summaries.length === 0) return 0
  let weightSum = 0
  let total = 0
  for (const row of summaries) {
    const w = SCENARIO_WEIGHTS[row.scenario] ?? 0.1
    weightSum += w
    total += row.score * w
  }
  return weightSum > 0 ? Math.round(total / weightSum) : 0
}

export function aggregateStrategy(strategy: MaterialStrategyId, summaries: BenchmarkSummary[]): StrategyAggregate {
  const gateFailures: string[] = []
  for (const row of summaries) {
    const gates = checkHardGates(row)
    if (!gates.passed) gateFailures.push(...gates.failures)
  }
  return {
    strategy,
    strategyLabel: metaForStrategy(strategy).label,
    weightedScore: weightedStrategyScore(summaries),
    summaries,
    gates: { passed: gateFailures.length === 0, failures: gateFailures },
  }
}

export function rankSummaries(summaries: BenchmarkSummary[]): BenchmarkSummary[] {
  return [...summaries].sort((a, b) => b.score - a.score)
}

export function buildBenchmarkReport(
  meta: VisualBenchmarkReportMeta,
  summaries: BenchmarkSummary[],
): VisualBenchmarkReport {
  const ranked = rankSummaries(summaries)
  return {
    type: 'visual-benchmark-report',
    version: 2,
    generatedAt: new Date().toISOString(),
    meta,
    thresholds: VISUAL_THRESHOLDS,
    sessions: summaries,
    ranked,
    aggregate: aggregateStrategy(meta.strategy, summaries),
  }
}

export function formatReportMarkdown(report: VisualBenchmarkReport): string {
  const { meta, aggregate, ranked, thresholds } = report
  const lines: string[] = [
    '# 视觉自动化基准报告',
    '',
    `生成时间：${report.generatedAt}`,
    `场景：${meta.scene} · 材质路线：**${meta.strategyLabel}** (\`${meta.strategy}\`)`,
    meta.gitBranch ? `分支：\`${meta.gitBranch}\`${meta.gitSha ? ` @ \`${meta.gitSha}\`` : ''}` : '',
    `视口：${meta.viewport.width}×${meta.viewport.height} · DPR ${meta.viewport.dpr}`,
    `每场景采样：${meta.durationSecPerScenario}s · ${meta.automated ? '自动' : '手动'}`,
    '',
    '## 总评',
    '',
    `| 指标 | 值 |`,
    `|------|-----|`,
    `| 加权得分 | **${aggregate.weightedScore}** / 100 |`,
    `| 硬门禁 | ${aggregate.gates.passed ? '✅ 通过' : '❌ 未通过'} |`,
    '',
  ]

  if (!aggregate.gates.passed) {
    lines.push('### 门禁失败项', '')
    for (const item of aggregate.gates.failures) lines.push(`- ${item}`)
    lines.push('')
  }

  lines.push(
    '## 分场景明细',
    '',
    '| 场景 | 得分 | fps̄ | flicker̄% | sharp̄ | 静止闪动 | 块px̄ |',
    '|------|-----:|-----:|--------:|------:|--------:|------:|',
  )
  for (const row of ranked) {
    lines.push(
      `| ${row.scenario} | ${row.score} | ${row.fpsMean} | ${row.flickerMean} | ${row.sharpnessMean} | ${row.stationaryFlickerHits} | ${row.blockScreenPxMean ?? '—'} |`,
    )
  }

  lines.push(
    '',
    '## 阈值参照',
    '',
    `- 静止 flicker 告警：>${thresholds.flickerStationaryPercent}%`,
    `- 锐度基线：${thresholds.sharpnessBaseline}`,
    `- 帧抖动 P95：${thresholds.frameJitterMs} ms`,
    `- 体素块屏幕宽度：≥ ${thresholds.minBlockScreenPx} px`,
    '',
    '## 解读提示',
    '',
    '- **得分**由闪动、锐度、fps、抖动、块像素宽度扣分得出；同一 `ioSeed` 下跨分支才可对比。',
    '- **锐度低**通常对应大面积纯色顶点色；**静止闪动**常见于 LOD/体素刷新。',
    '- 门禁未通过时不建议作为材质主线候选，即使加权分较高。',
    '',
  )

  return lines.filter((line) => line !== undefined).join('\n')
}

export function formatReportHtml(report: VisualBenchmarkReport): string {
  const md = formatReportMarkdown(report)
  const escaped = md
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/\n\n/g, '</p><p>')
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"/><title>视觉报告</title>
<style>body{font-family:system-ui,sans-serif;max-width:880px;margin:2rem auto;padding:0 1rem;line-height:1.55}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}th{background:#f4f4f4}</style>
</head><body><p>${escaped}</p></body></html>`
}

/** 从探针样本序列直接汇总（供单测与批处理）。 */
export function samplesToSummary(
  strategy: MaterialStrategyId,
  scenario: BenchmarkScenario,
  samples: VisualSample[],
): BenchmarkSummary {
  return summarizeBenchmarkSession({
    id: 'synthetic',
    strategy,
    scenario,
    startedAt: new Date().toISOString(),
    endedAt: new Date().toISOString(),
    samples,
  })
}