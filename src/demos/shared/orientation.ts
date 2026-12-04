import { Quat, Vec3 } from '../../core/math64'

/** 用“上”和“前”拼一个朝向。前向量几乎与上平行时返回 fallback。 */
export function orientationFromUpForward(up: Vec3, forward: Vec3, fallback: Quat): Quat {
  if (up.lengthSq() === 0) return fallback.clone()
  const y = up.normalize()
  const drop = y.scale(forward.dot(y))
  const projected = forward.sub(drop)
  if (projected.lengthSq() < 1e-8) return fallback.clone()
  projected.normalizeMut()
  const back = projected.scale(-1)
  const right = y.cross(back).normalize()
  const upright = back.cross(right).normalize()
  return Quat.fromBasis(right, upright, back)
}
