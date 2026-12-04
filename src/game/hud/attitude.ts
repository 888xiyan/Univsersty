import { Quat, Vec3 } from '../../core/math64'

/** 相对当地天顶的姿态。俯仰、坡度都是弧度，抬头为正，右翼下压为正。 */
export interface Attitude {
  pitch: number
  bank: number
}

export const HORIZON_STORAGE_KEY = 'univsersty.horizon'

const WORLD_UP = new Vec3(0, 1, 0)

/**
 * 从载具姿态读人工地平仪。
 * 机头是局部 -Z，右翼是局部 +X，头顶是局部 +Y。
 * `worldUp` 用行星径向，深空没有天体时用世界 Y。
 */
export function readAttitude(rotation: Quat, worldUp: Vec3): Attitude {
  const vertical = worldUp.lengthSq() === 0 ? WORLD_UP : worldUp.normalize()
  const forward = rotation.rotate(new Vec3(0, 0, -1))
  const up = rotation.rotate(new Vec3(0, 1, 0))
  const right = rotation.rotate(new Vec3(1, 0, 0))
  const pitch = Math.asin(clamp(forward.dot(vertical), -1, 1))
  const alongNose = forward.dot(vertical)
  const projected = vertical.sub(forward.scale(alongNose))
  if (projected.lengthSq() < 1e-8) return { pitch, bank: 0 }
  const horizonUp = projected.normalize()
  const bank = Math.atan2(-right.dot(horizonUp), up.dot(horizonUp))
  return { pitch, bank }
}

export function formatAttitude(attitude: Attitude): string {
  return `俯仰 ${signedDegrees(attitude.pitch)}  坡度 ${signedDegrees(attitude.bank)}`
}

export function readHorizonVisible(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    return storage.getItem(HORIZON_STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}

export function writeHorizonVisible(storage: Pick<Storage, 'setItem'>, visible: boolean): void {
  try {
    storage.setItem(HORIZON_STORAGE_KEY, visible ? '1' : '0')
  } catch {
    // 隐私模式写不进时，这一次会话里的开关仍然有效。
  }
}

function signedDegrees(radians: number): string {
  const degrees = Math.round((radians * 180) / Math.PI * 10) / 10
  if (Math.abs(degrees) < 0.05) return '0.0°'
  return `${degrees > 0 ? '+' : '-'}${Math.abs(degrees).toFixed(1)}°`
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
