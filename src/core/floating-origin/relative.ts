import { Mat4, Quat, Vec3 } from '../math64'

const scratchInv = new Quat()
const scratchPos = new Vec3()

/**
 * 相机相对位置：`inv(camRot) * (worldPos - camPos)`。
 * 结果是相机附近的小数值，可以安全降成 Float32。
 */
export function cameraRelativePosition(camPos: Vec3, camRot: Quat, worldPos: Vec3, out = new Vec3()): Vec3 {
  scratchPos.copy(worldPos).subMut(camPos)
  scratchInv.copy(camRot).invertMut()
  return scratchInv.rotateInto(scratchPos, out)
}

/**
 * `M_rel = inverse(T(camera)) * T(world)`，列主序。
 * 相机物体在 Three.js 里保持单位矩阵，朝向写进这个相对矩阵。
 */
export function cameraRelativeMatrix(
  camPos: Vec3,
  camRot: Quat,
  worldPos: Vec3,
  worldRot: Quat,
  out = new Mat4(),
): Mat4 {
  const relPos = cameraRelativePosition(camPos, camRot, worldPos, scratchPos)
  scratchInv.copy(camRot).invertMut()
  const relRot = new Quat().multiplyQuats(scratchInv, worldRot)
  return out.compose(relPos, relRot)
}

/** 同一相对矩阵，复用调用方提供的四元数暂存，避免热路径分配。 */
export function cameraRelativeMatrixInto(
  camPos: Vec3,
  camRot: Quat,
  worldPos: Vec3,
  worldRot: Quat,
  outMat: Mat4,
  relPos: Vec3,
  relRot: Quat,
): Mat4 {
  cameraRelativePosition(camPos, camRot, worldPos, relPos)
  relRot.multiplyQuats(scratchInv.copy(camRot).invertMut(), worldRot)
  return outMat.compose(relPos, relRot)
}
