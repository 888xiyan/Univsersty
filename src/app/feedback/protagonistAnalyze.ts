import type { ProtagonistSession } from './ProtagonistSessionLog'
import { PENETRATING_GAP_M } from './ProtagonistSessionLog'

export const LOD_JUMP_M = 0.5
export const LOD_WINDOW_S = 0.5
export const PENETRATING_RATIO_MAX = 0.01

export interface WalkGate {
  sessionId: string
  roundId: string
  trial: number
  route: string | null
  frameCount: number
  penetratingRatio: number
  minGap: number
  maxLodJump: number
  userMarks: number
  passed: boolean
  reasons: string[]
}

export function analyzeWalk(session: ProtagonistSession): WalkGate {
  const frames = session.frames
  const minGap = frames.reduce((min, frame) => Math.min(min, frame.gap), Number.POSITIVE_INFINITY)
  const penetrating = frames.filter((frame) => frame.gap < PENETRATING_GAP_M).length
  const penetratingRatio = frames.length === 0 ? 1 : penetrating / frames.length
  const maxLodJump = lodJump(frames)
  const reasons: string[] = []
  if (frames.length === 0) reasons.push('没有帧')
  if (!(penetratingRatio < PENETRATING_RATIO_MAX)) {
    reasons.push(`埋地帧 ${(penetratingRatio * 100).toFixed(2)}%`)
  }
  if (!(minGap > PENETRATING_GAP_M)) reasons.push(`最低 gap ${minGap.toFixed(3)} m`)
  if (!(maxLodJump < LOD_JUMP_M)) reasons.push(`LOD 跳变 ${maxLodJump.toFixed(3)} m`)
  return {
    sessionId: session.sessionId,
    roundId: session.round.id,
    trial: session.round.trial,
    route: session.meta.route,
    frameCount: frames.length,
    penetratingRatio,
    minGap: frames.length === 0 ? 0 : minGap,
    maxLodJump,
    userMarks: session.events.filter((event) => event.type === 'user_mark').length,
    passed: reasons.length === 0,
    reasons,
  }
}

export function compareWalk(sessions: readonly ProtagonistSession[]): string {
  const gates = sessions.map(analyzeWalk)
  const lines = [
    '# 步行日志对比',
    '',
    `会话数：${sessions.length} · 生成于 ${new Date().toISOString()}`,
    '',
    '| 路线 | 轮次 | 帧 | 埋地占比 | 最低 gap | LOD 跳变 | 书签 | 门禁 |',
    '|------|------|---:|---------:|---------:|---------:|-----:|:----:|',
  ]
  for (const gate of gates) {
    lines.push(
      `| ${gate.route ?? '—'} | ${gate.roundId} #${gate.trial} | ${gate.frameCount} | ${(gate.penetratingRatio * 100).toFixed(2)}% | ${gate.minGap.toFixed(3)} | ${gate.maxLodJump.toFixed(3)} | ${gate.userMarks} | ${gate.passed ? '通过' : '未过'} |`,
    )
  }
  lines.push('', '## 未过门禁', '')
  const failed = gates.filter((gate) => !gate.passed)
  if (failed.length === 0) lines.push('没有。')
  for (const gate of failed) lines.push(`- ${gate.roundId} #${gate.trial}：${gate.reasons.join('；')}`)
  lines.push('')
  return lines.join('\n')
}

function lodJump(frames: ProtagonistSession['frames']): number {
  let worst = 0
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i]!
    if (!frame.flags.includes('lodChanged')) continue
    const start = i > 0 ? frames[i - 1]!.gap : frame.gap
    worst = Math.max(worst, Math.abs(frame.gap - start))
    for (let j = i; j < frames.length; j++) {
      const later = frames[j]!
      if (later.t - frame.t > LOD_WINDOW_S) break
      worst = Math.max(worst, Math.abs(later.gap - frame.gap))
    }
  }
  return worst
}
