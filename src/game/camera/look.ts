import { Quat, Vec3 } from '../../core/math64'

/** 相机朝向。局部 -Z 指向 forward，局部 Y 贴着 up。 */
export function lookRotation(up: Vec3, forward: Vec3): Quat {
  if (up.lengthSq() === 0) return Quat.identity()
  const y = up.normalize()
  let projected = forward.sub(y.scale(forward.dot(y)))
  if (projected.lengthSq() < 1e-8) {
    const ref = Math.abs(y.y) > 0.9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)
    projected = ref.sub(y.scale(y.dot(ref)))
  }
  const ahead = projected.normalize()
  const back = ahead.scale(-1)
  const right = y.cross(back).normalize()
  const upright = back.cross(right).normalize()
  return Quat.fromBasis(right, upright, back)
}
