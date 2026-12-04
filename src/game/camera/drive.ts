import { Vec3 } from '../../core/math64'

/**
 * 驾驶第三人称。局部 Y 向上，-Z 在船尾。
 * 油门越大，弹簧臂沿船尾再拉远一截。
 */
export function driveCameraLocal(shipHeight: number, shipLength: number, thrust: number): Vec3 {
  const pull = 1 + Math.min(1, Math.abs(thrust)) * 0.45
  return new Vec3(0, shipHeight * 1.2, -shipLength * 2.2 * pull)
}
