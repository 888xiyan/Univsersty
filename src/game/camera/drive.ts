import { Quat, Vec3 } from '../../core/math64'

/** 相对船尾的左右环视。超过这个角就停，避免镜头绕到机头前面。 */
export const CHASE_YAW_LIMIT = 2.2

/**
 * 驾驶第三人称。局部 Y 向上，局部 -Z 是机头，镜头放在 +Z 船尾。
 * 油门越大，弹簧臂沿船尾再拉远一截。正推力让船离开镜头往前走。
 */
export function driveCameraLocal(shipHeight: number, shipLength: number, thrust: number): Vec3 {
  const pull = 1 + Math.min(1, Math.abs(thrust)) * 0.45
  return new Vec3(0, shipHeight * 1.2, shipLength * 2.2 * pull)
}

/** 绕机体向上的轴转弹簧臂。正角度把镜头转到船的右侧。 */
export function orbitChaseOffset(offset: Vec3, yaw: number): Vec3 {
  if (yaw === 0) return offset
  return Quat.fromAxisAngle(new Vec3(0, 1, 0), yaw).rotate(offset)
}

export function clampChaseYaw(yaw: number): number {
  return Math.min(CHASE_YAW_LIMIT, Math.max(-CHASE_YAW_LIMIT, yaw))
}
