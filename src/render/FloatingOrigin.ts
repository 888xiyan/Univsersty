import type { Object3D } from 'three'
import { cameraRelativeMatrixInto } from '../core/floating-origin/relative'
import { Mat4, Quat, Vec3 } from '../core/math64'

/**
 * 把 Float64 世界变换写成 Three.js 物体的相机相对矩阵。
 * 调用方必须把 THREE.Camera 钉在单位矩阵上，否则朝向会被施加两次。
 */
export class FloatingOrigin {
  readonly cameraPos = new Vec3()
  readonly cameraRot = Quat.identity()

  private readonly matrix = new Mat4()
  private readonly relativePosition = new Vec3()
  private readonly relativeRotation = new Quat()
  private readonly array = new Float32Array(16)

  setCamera(position: Vec3, rotation: Quat): void {
    this.cameraPos.copy(position)
    this.cameraRot.copy(rotation)
  }

  sync(object: Object3D, worldPos: Vec3, worldRot: Quat): void {
    cameraRelativeMatrixInto(
      this.cameraPos,
      this.cameraRot,
      worldPos,
      worldRot,
      this.matrix,
      this.relativePosition,
      this.relativeRotation,
    )
    this.array.set(this.matrix.m)
    object.matrixAutoUpdate = false
    object.matrix.fromArray(this.array)
    object.matrixWorld.copy(object.matrix)
    object.updateMatrixWorld(true)
  }

  pinCamera(camera: Object3D): void {
    camera.position.set(0, 0, 0)
    camera.quaternion.identity()
    camera.scale.set(1, 1, 1)
    camera.updateMatrixWorld(true)
  }
}

/** 项目管理文档里的同步器名称。 */
export { FloatingOrigin as FloatingOriginRenderer }
