import { describe, expect, it } from 'vitest'
import { Vec3 } from '../src/core/math64'
import { analyzeWalk, compareWalk } from '../src/app/feedback/protagonistAnalyze'
import { recordIoBaseline } from '../src/app/feedback/protagonistBaseline'
import {
  ProtagonistSessionLog,
  type ProtagonistMeta,
  type ProtagonistSample,
  type ProtagonistSession,
} from '../src/app/feedback/ProtagonistSessionLog'
import { parseProtagonistQuery } from '../src/app/feedback/protagonistQuery'
import { poseAt } from '../src/scene/io/replayProtagonist'

const META: ProtagonistMeta = {
  scene: 'scene/io',
  gitSha: 'test',
  branch: 'main',
  ioSeed: 1,
  radius: 6000,
  heightScale: 420,
  materialStrategy: 'vertex-color',
  colBranch: null,
  route: 'standard-v1',
}

function sample(gap: number, wishF = 0, stage = 'L3_SURFACE'): ProtagonistSample {
  return {
    feet: [0, 0, 6000 + gap],
    up: [0, 0, 1],
    yaw: 0.2,
    pitch: 0,
    wish: { f: wishF, r: 0 },
    interior: false,
    shellHeight: 6000,
    feetRadius: 6000 + gap,
    gap,
    voxelStage: stage,
    blockSize: 4,
    columnDelta: null,
  }
}

function drive(log: ProtagonistSessionLog, seconds: number, gap: number, wishF = 0, stage = 'L3_SURFACE'): void {
  const dt = 1 / 60
  const steps = Math.round(seconds / dt)
  for (let i = 0; i < steps; i++) log.observe(dt, sample(gap, wishF, stage))
}

describe('步行日志', () => {
  it('平稳走路大约 10Hz', () => {
    const log = new ProtagonistSessionLog(() => '2026-12-05T00:00:00.000Z')
    log.start({ id: 'baseline-main-01', trial: 1, label: '测试' }, META, 'ps_test')
    drive(log, 1, 0.01, 1)
    const session = log.stop()
    expect(session?.type).toBe('protagonist-session')
    expect(session?.version).toBe(1)
    expect(session?.frames.length).toBe(10)
    expect(session?.events[0]).toMatchObject({ type: 'landed', t: 0 })
    expect(session?.events.some((event) => event.detail === 'standard-A1')).toBe(true)
    expect(session?.frames[0]?.wish).toEqual({ f: 1, r: 0 })
  })

  it('埋地时加密，恢复后再保持半秒', () => {
    const log = new ProtagonistSessionLog()
    log.start({ id: 'dense', trial: 1, label: 'dense' }, { ...META, route: null })
    drive(log, 0.4, -0.08, 1)
    const buried = log.frameCount
    drive(log, 0.2, 0.01, 1)
    const held = log.frameCount
    expect(buried).toBeGreaterThan(8)
    expect(held).toBeGreaterThan(buried + 3)
  })

  it('站稳两秒后降到 2Hz', () => {
    const log = new ProtagonistSessionLog()
    log.start({ id: 'still', trial: 1, label: 'still' }, { ...META, route: null })
    drive(log, 4, 0.01, 0)
    const session = log.stop()!
    const late = session.frames.filter((frame) => frame.t > 2.2)
    expect(late.length).toBeGreaterThan(1)
    for (let i = 1; i < late.length; i++) {
      expect(late[i]!.t - late[i - 1]!.t).toBeGreaterThan(0.4)
    }
  })

  it('穿模起止和 M 书签写进事件', () => {
    const log = new ProtagonistSessionLog()
    log.start({ id: 'pen', trial: 2, label: 'pen' }, { ...META, route: 'steep-v1' })
    log.observe(1 / 60, sample(-0.2, 1))
    log.mark('user_mark', '这里穿了')
    log.observe(1 / 60, sample(0.02, 1))
    const session = log.stop()!
    expect(session.events.map((event) => event.type)).toEqual([
      'landed',
      'route_segment',
      'penetration_start',
      'user_mark',
      'penetration_end',
    ])
    expect(session.frames[0]?.flags).toContain('penetrating')
    expect(session.events.find((event) => event.type === 'route_segment')?.detail).toBe('steep-B1')
  })

  it('LOD 切换打标，并在半秒内跳过 0.5 米时门禁失败', () => {
    const log = new ProtagonistSessionLog()
    log.start({ id: 'lod', trial: 1, label: 'lod' }, { ...META, route: 'full-v1' })
    log.observe(0.1, sample(0.01, 1, 'L2_STREAM'))
    log.observe(0.1, sample(0.7, 1, 'L3_SURFACE'))
    const session = log.stop()!
    expect(session.frames[1]?.flags).toContain('lodChanged')
    const gate = analyzeWalk(session)
    expect(gate.passed).toBe(false)
    expect(gate.reasons.some((reason) => reason.includes('LOD'))).toBe(true)
  })

  it('干净会话通过门禁，对比表能列出轮次', () => {
    const log = new ProtagonistSessionLog()
    log.start({ id: 'ok', trial: 1, label: 'ok' }, META)
    drive(log, 0.5, 0.02, 1)
    const session = log.stop()!
    expect(analyzeWalk(session).passed).toBe(true)
    expect(compareWalk([session])).toContain('通过')
  })

  it('URL 读出轮次、路线和回放', () => {
    expect(parseProtagonistQuery('')).toBeNull()
    const query = parseProtagonistQuery('?protagonistLog=1&round=baseline-main-01&trial=3&route=full-v1')
    expect(query).toMatchObject({ record: true, roundId: 'baseline-main-01', trial: 3, route: 'full-v1', replayId: null })
    expect(parseProtagonistQuery('?protagonistReplay=ps_1')?.replayId).toBe('ps_1')
  })

  it('回放在两帧之间插值脚和朝向', () => {
    const session: ProtagonistSession = {
      type: 'protagonist-session',
      version: 1,
      sessionId: 'ps_replay',
      round: { id: 'r', trial: 1, label: 'r' },
      meta: META,
      events: [],
      frames: [
        { ...sample(0), t: 0, yaw: 0, feet: [0, 0, 10], up: [0, 0, 1], flags: [] },
        { ...sample(0), t: 1, yaw: Math.PI * 1.5, feet: [0, 4, 10], up: [0, 0, 1], flags: [] },
      ],
    }
    const mid = poseAt(session, 0.5)
    expect(mid?.feet[1]).toBeCloseTo(2)
    expect(mid?.yaw).toBeCloseTo(-Math.PI * 0.25)
    expect(poseAt(session, -1)?.feet[2]).toBe(10)
    expect(new Vec3(...(mid?.feet ?? [0, 0, 0])).y).toBeCloseTo(2)
  })
})

describe('脚本基线', () => {
  it('默认木卫一种子上能录到贴地的直行', () => {
    const session = recordIoBaseline(1)
    expect(session.meta.ioSeed).toBe(18_216_001)
    expect(session.meta.route).toBe('scripted-r0')
    expect(session.frames.length).toBeGreaterThan(20)
    const gate = analyzeWalk(session)
    expect(gate.minGap).toBeGreaterThan(-0.15)
    expect(gate.passed).toBe(true)
  })
})
