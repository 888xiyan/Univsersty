/** 主角步行会话。10Hz 常规采样，埋地或 LOD 切换时加密到 30Hz，站稳后降到 2Hz。 */

export const SAMPLE_HZ = 10
export const DENSE_HZ = 30
export const THROTTLE_HZ = 2
export const DENSE_GAP_M = -0.05
export const PENETRATING_GAP_M = -0.15
export const FLOATING_GAP_M = 0.45
export const SPIKE_GAP_M = 0.2
export const DENSE_HOLD_S = 0.5
export const STILL_GAP_M = 0.02
export const STILL_HOLD_S = 2

export type ProtagonistFlag = 'penetrating' | 'floating' | 'lodChanged'

export type ProtagonistEventType =
  | 'landed'
  | 'entered_ship'
  | 'exited_ship'
  | 'penetration_start'
  | 'penetration_end'
  | 'user_mark'
  | 'route_segment'

export interface ProtagonistWish {
  f: number
  r: number
}

export interface ProtagonistFrame {
  t: number
  feet: [number, number, number]
  up: [number, number, number]
  yaw: number
  pitch: number
  wish: ProtagonistWish
  interior: boolean
  shellHeight: number
  feetRadius: number
  gap: number
  voxelStage: string | null
  blockSize: number | null
  columnDelta: number | null
  flags: ProtagonistFlag[]
}

export interface ProtagonistEvent {
  t: number
  type: ProtagonistEventType
  detail?: string
}

export interface ProtagonistMeta {
  scene: string
  gitSha: string
  branch: string
  ioSeed: number
  radius: number
  heightScale: number
  materialStrategy: string
  colBranch: string | null
  route: string | null
  heightScaleOverride?: boolean
}

export interface ProtagonistRound {
  id: string
  trial: number
  label: string
}

export interface ProtagonistSession {
  type: 'protagonist-session'
  version: 1
  sessionId: string
  round: ProtagonistRound
  meta: ProtagonistMeta
  events: ProtagonistEvent[]
  frames: ProtagonistFrame[]
}

export interface ProtagonistSample {
  feet: [number, number, number]
  up: [number, number, number]
  yaw: number
  pitch: number
  wish: ProtagonistWish
  interior: boolean
  shellHeight: number
  feetRadius: number
  gap: number
  voxelStage: string | null
  blockSize: number | null
  columnDelta: number | null
}

const STORAGE_PREFIX = 'univsersty:protagonist:'

export function isProtagonistSession(value: unknown): value is ProtagonistSession {
  if (!value || typeof value !== 'object') return false
  const session = value as ProtagonistSession
  return session.type === 'protagonist-session' && session.version === 1 && Array.isArray(session.frames)
}

export function saveProtagonistSession(store: Storage, session: ProtagonistSession): boolean {
  try {
    const text = JSON.stringify(session)
    if (text.length > 4_500_000) return false
    store.setItem(STORAGE_PREFIX + session.sessionId, text)
    store.setItem(STORAGE_PREFIX + 'last', session.sessionId)
    return true
  } catch {
    return false
  }
}

export function loadProtagonistSession(store: Storage, sessionId: string): ProtagonistSession | null {
  try {
    const raw = store.getItem(STORAGE_PREFIX + sessionId)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isProtagonistSession(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function downloadProtagonistSession(session: ProtagonistSession): void {
  const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const round = session.round.id.replace(/[^\w.-]+/g, '_')
  link.href = url
  link.download = `${round}-t${session.round.trial}-${session.sessionId.replace(/[:.]/g, '-')}.json`
  link.click()
  URL.revokeObjectURL(url)
}

export class ProtagonistSessionLog {
  private recording = false
  private stopped = false
  private t = 0
  private accum = 0
  private force = false
  private denseUntil = 0
  private stillFor = 0
  private seen = false
  private prevGap: number | null = null
  private prevStage: string | null = null
  private prevBlock: number | null = null
  private prevInterior = false
  private penetrating = false
  private session: ProtagonistSession | null = null
  private readonly gaps: number[] = []

  constructor(private readonly now: () => string = () => new Date().toISOString()) {}

  get active(): boolean {
    return this.recording
  }

  get finished(): boolean {
    return this.stopped
  }

  get frameCount(): number {
    return this.session?.frames.length ?? 0
  }

  get lastGap(): number | null {
    return this.gaps.length > 0 ? this.gaps[this.gaps.length - 1]! : null
  }

  recentGaps(): readonly number[] {
    return this.gaps
  }

  current(): ProtagonistSession | null {
    return this.session
  }

  start(round: ProtagonistRound, meta: ProtagonistMeta, sessionId?: string): void {
    this.recording = true
    this.stopped = false
    this.t = 0
    this.accum = 0
    this.force = true
    this.denseUntil = 0
    this.stillFor = 0
    this.seen = false
    this.prevGap = null
    this.prevStage = null
    this.prevBlock = null
    this.prevInterior = false
    this.penetrating = false
    this.gaps.length = 0
    this.session = {
      type: 'protagonist-session',
      version: 1,
      sessionId: sessionId ?? `ps_${this.now()}`,
      round,
      meta,
      events: [{ t: 0, type: 'landed' }],
      frames: [],
    }
    const opening = openingSegment(meta.route)
    if (opening) this.session.events.push({ t: 0, type: 'route_segment', detail: opening })
  }

  mark(type: ProtagonistEventType, detail?: string): void {
    if (!this.recording || !this.session) return
    const event: ProtagonistEvent = { t: this.t, type }
    if (detail) event.detail = detail
    this.session.events.push(event)
  }

  observe(dt: number, sample: ProtagonistSample): void {
    if (!this.recording || !this.session || !(dt > 0)) return
    this.t += dt
    const lodChanged = this.seen && (sample.voxelStage !== this.prevStage || sample.blockSize !== this.prevBlock)
    const delta = this.prevGap === null ? 0 : sample.gap - this.prevGap
    if (sample.gap < DENSE_GAP_M || Math.abs(delta) > SPIKE_GAP_M || lodChanged) this.denseUntil = this.t + DENSE_HOLD_S
    const still = Math.abs(sample.wish.f) < 1e-3 && Math.abs(sample.wish.r) < 1e-3 && Math.abs(sample.gap) < STILL_GAP_M
    this.stillFor = still ? this.stillFor + dt : 0
    if (this.seen && sample.interior && !this.prevInterior) this.mark('entered_ship')
    if (this.seen && !sample.interior && this.prevInterior) this.mark('exited_ship')
    const buried = sample.gap < PENETRATING_GAP_M
    if (buried && !this.penetrating) this.mark('penetration_start')
    if (!buried && this.penetrating) this.mark('penetration_end')
    this.penetrating = buried
    this.prevGap = sample.gap
    this.prevStage = sample.voxelStage
    this.prevBlock = sample.blockSize
    this.prevInterior = sample.interior
    this.seen = true

    this.accum += dt
    const interval = this.interval()
    if (!this.force && this.accum + 1e-9 < interval) return
    if (this.accum + 1e-9 >= interval) this.accum -= interval
    else this.accum = 0
    this.force = false
    this.emit(sample, lodChanged, buried)
  }

  stop(): ProtagonistSession | null {
    if (!this.session) return null
    this.recording = false
    this.stopped = true
    if (this.penetrating) this.mark('penetration_end')
    return this.session
  }

  private interval(): number {
    if (this.t < this.denseUntil) return 1 / DENSE_HZ
    if (this.stillFor >= STILL_HOLD_S) return 1 / THROTTLE_HZ
    return 1 / SAMPLE_HZ
  }

  private emit(sample: ProtagonistSample, lodChanged: boolean, buried: boolean): void {
    if (!this.session) return
    const flags: ProtagonistFlag[] = []
    if (buried) flags.push('penetrating')
    if (sample.gap > FLOATING_GAP_M) flags.push('floating')
    if (lodChanged) flags.push('lodChanged')
    this.session.frames.push({
      t: this.t,
      feet: sample.feet,
      up: sample.up,
      yaw: sample.yaw,
      pitch: sample.pitch,
      wish: { f: sample.wish.f, r: sample.wish.r },
      interior: sample.interior,
      shellHeight: sample.shellHeight,
      feetRadius: sample.feetRadius,
      gap: sample.gap,
      voxelStage: sample.voxelStage,
      blockSize: sample.blockSize,
      columnDelta: sample.columnDelta,
      flags,
    })
    this.gaps.push(sample.gap)
    if (this.gaps.length > 80) this.gaps.shift()
  }
}

function openingSegment(route: string | null): string | null {
  if (route === 'standard-v1' || route === 'full-v1') return 'standard-A1'
  if (route === 'steep-v1') return 'steep-B1'
  return null
}
