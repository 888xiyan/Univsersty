import { Vec3 } from '../../core/math64'
import type { ProtagonistFrame, ProtagonistSession } from '../../app/feedback/ProtagonistSessionLog'
import type { BlockVolume } from '../../world/entity/Walker'
import type { OnFoot } from './onFoot'

export interface ReplayPose {
  feet: [number, number, number]
  up: [number, number, number]
  yaw: number
  pitch: number
  wish: { f: number; r: number }
  interior: boolean
}

/** 按会话时间取姿态。两帧之间线性插值，超出两端则停在端点。 */
export function poseAt(session: ProtagonistSession, time: number): ReplayPose | null {
  const frames = session.frames
  if (frames.length === 0) return null
  if (time <= frames[0]!.t) return fromFrame(frames[0]!)
  const last = frames[frames.length - 1]!
  if (time >= last.t) return fromFrame(last)
  let hi = 1
  while (hi < frames.length && frames[hi]!.t < time) hi++
  const b = frames[hi]!
  const a = frames[hi - 1]!
  const span = b.t - a.t
  const u = span <= 1e-9 ? 0 : (time - a.t) / span
  return {
    feet: lerp3(a.feet, b.feet, u),
    up: normalize3(lerp3(a.up, b.up, u)),
    yaw: lerpAngle(a.yaw, b.yaw, u),
    pitch: a.pitch + (b.pitch - a.pitch) * u,
    wish: { f: a.wish.f + (b.wish.f - a.wish.f) * u, r: a.wish.r + (b.wish.r - a.wish.r) * u },
    interior: u < 0.5 ? a.interior : b.interior,
  }
}

export function applyReplayPose(
  onFoot: OnFoot,
  pose: ReplayPose,
  planet: Vec3,
  heightAt: (dir: Vec3) => number,
  volumes: readonly BlockVolume[],
  surfaceRadius = 0,
): void {
  onFoot.active = true
  onFoot.feet.set(pose.feet[0], pose.feet[1], pose.feet[2])
  const up = new Vec3(pose.up[0], pose.up[1], pose.up[2])
  onFoot.up = up.lengthSq() === 0 ? new Vec3(0, 1, 0) : up.normalize()
  onFoot.yaw = pose.yaw
  onFoot.pitch = pose.pitch
  onFoot.interior = pose.interior
  onFoot.frameCamera(planet, heightAt, volumes, surfaceRadius)
}

function fromFrame(frame: ProtagonistFrame): ReplayPose {
  return {
    feet: frame.feet,
    up: frame.up,
    yaw: frame.yaw,
    pitch: frame.pitch,
    wish: frame.wish,
    interior: frame.interior,
  }
}

function lerp3(a: [number, number, number], b: [number, number, number], u: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]
}

function normalize3(v: [number, number, number]): [number, number, number] {
  const length = Math.hypot(v[0], v[1], v[2])
  if (length === 0) return [0, 1, 0]
  return [v[0] / length, v[1] / length, v[2] / length]
}

function lerpAngle(a: number, b: number, u: number): number {
  let delta = b - a
  while (delta > Math.PI) delta -= Math.PI * 2
  while (delta < -Math.PI) delta += Math.PI * 2
  return a + delta * u
}
