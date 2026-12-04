import { Quat, Vec3 } from '../../core/math64'

/**
 * 相机或载具朝向。局部 -Z 沿着 forward，俯仰保留。
 * 局部 Y 尽量贴着 up，不额外翻滚。视线几乎平行天顶时改用固定参考轴。
 */
export function lookRotation(up: Vec3, forward: Vec3): Quat {
  if (up.lengthSq() === 0 || forward.lengthSq() === 0) return Quat.identity()
  const y = up.normalize()
  const look = forward.normalize()
  let side = look.cross(y)
  if (side.lengthSq() < 1e-8) {
    const ref = Math.abs(y.y) > 0.9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)
    side = look.cross(ref)
    if (side.lengthSq() < 1e-8) side = look.cross(new Vec3(0, 0, 1))
  }
  const right = side.normalize()
  const back = look.scale(-1)
  const upright = back.cross(right).normalize()
  return Quat.fromBasis(right, upright, back)
}

/** 在天顶切面上转 yaw，再绕右轴抬 pitch。抬头为正。 */
export function orientOnSurface(up: Vec3, yaw: number, pitch: number): Quat {
  if (up.lengthSq() === 0) return Quat.identity()
  const y = up.normalize()
  const { east, north } = tangent(y)
  const ahead = north.scale(Math.cos(yaw)).add(east.scale(Math.sin(yaw)))
  const look = ahead.scale(Math.cos(pitch)).add(y.scale(Math.sin(pitch)))
  return lookRotation(y, look)
}

function tangent(up: Vec3): { east: Vec3; north: Vec3 } {
  const ref = Math.abs(up.y) > 0.9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)
  const east = up.cross(ref).normalize()
  const north = east.cross(up).normalize()
  return { east, north }
}
