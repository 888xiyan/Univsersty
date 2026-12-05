import type { BenchmarkScenario } from '../app/feedback/VisualBenchmark'
import { MATERIAL_STRATEGIES, readMaterialStrategy, type MaterialStrategyId } from './materialStrategy'

export interface VisualBenchRunConfig {
  automated: boolean
  strategy: MaterialStrategyId
  scenarios: BenchmarkScenario[]
  durationSecPerScenario: number
  warmupSec: number
  sampleEveryFrames: number
  skipStory: boolean
  skipAudio: boolean
  publishToWindow: boolean
}

const DEFAULT_SCENARIOS: BenchmarkScenario[] = ['standing', 'slow-walk', 'dive', 'build']

export function parseVisualBenchConfig(search = window.location.search): VisualBenchRunConfig | null {
  const params = new URLSearchParams(search)
  if (params.get('visualAuto') !== '1' && params.get('visualBench') !== '1') return null

  const strategyParam = params.get('strategy')
  const valid = new Set(MATERIAL_STRATEGIES.map((s) => s.id))
  const strategy =
    strategyParam && valid.has(strategyParam as MaterialStrategyId)
      ? (strategyParam as MaterialStrategyId)
      : readMaterialStrategy()

  const scenariosParam = params.get('scenarios')
  let scenarios: BenchmarkScenario[] = scenariosParam
    ? (scenariosParam
        .split(',')
        .filter((s) => DEFAULT_SCENARIOS.includes(s as BenchmarkScenario)) as BenchmarkScenario[])
    : [...DEFAULT_SCENARIOS]
  if (scenarios.length === 0) scenarios = [...DEFAULT_SCENARIOS]

  return {
    automated: params.get('visualAuto') === '1',
    strategy,
    scenarios,
    durationSecPerScenario: Math.max(3, Number(params.get('duration') ?? 10) || 10),
    warmupSec: Math.max(0, Number(params.get('warmup') ?? 0.8) || 0.8),
    sampleEveryFrames: Math.max(1, Number(params.get('sampleEvery') ?? 6) || 6),
    skipStory: params.get('story') !== '0',
    skipAudio: params.get('audio') !== '1',
    publishToWindow: true,
  }
}

export interface VisualBenchWindowState {
  status: 'idle' | 'running' | 'done' | 'error'
  progress: { scenario: BenchmarkScenario | null; index: number; total: number; elapsedSec: number }
  report: import('./visualScoring').VisualBenchmarkReport | null
  error: string | null
}

declare global {
  interface Window {
    __VISUAL_BENCH__?: VisualBenchWindowState
  }
}

export function publishBenchState(state: VisualBenchWindowState): void {
  window.__VISUAL_BENCH__ = state
  window.dispatchEvent(new CustomEvent('visual-bench', { detail: state }))
}