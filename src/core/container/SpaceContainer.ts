import { Quat, Vec3 } from '../math64'
import { GRAVITY_ZERO, type GravityModel } from './GravityModel'

/**
 * 带局部坐标系、重力规则和包围体的空间节点。
 * localPos / localRot / localVel 都相对父节点，分量是 Float64。
 * localVel 在父节点坐标系中；localAngVel 在本节点刚体坐标系中（rad/s）。
 */
export class SpaceContainer {
  name: string
  parent: SpaceContainer | null = null
  readonly children: SpaceContainer[] = []

  localPos = new Vec3()
  localRot = Quat.identity()
  localVel = new Vec3()
  localAngVel = new Vec3()

  /** 包围球半径。盒子节点取外接球，供“最小包含容器”选择。 */
  boundingRadius = 0
  /** 为 true 时包含整个宇宙（根节点）。 */
  infinite = false
  shape: 'sphere' | 'box' = 'sphere'
  halfExtents = new Vec3(1, 1, 1)
  gravity: GravityModel = GRAVITY_ZERO

  worldPos = new Vec3()
  worldRot = Quat.identity()
  worldVel = new Vec3()
  worldAngVel = new Vec3()

  constructor(name: string) {
    this.name = name
  }

  addChild(child: SpaceContainer): void {
    if (child.parent === this) return
    child.parent?.removeChild(child)
    child.parent = this
    this.children.push(child)
  }

  removeChild(child: SpaceContainer): void {
    const index = this.children.indexOf(child)
    if (index >= 0) this.children.splice(index, 1)
    if (child.parent === this) child.parent = null
  }

  containsWorldPoint(point: Vec3): boolean {
    if (this.infinite) return true
    const dx = point.x - this.worldPos.x
    const dy = point.y - this.worldPos.y
    const dz = point.z - this.worldPos.z
    const local = this.worldRot.clone().invert().rotate(new Vec3(dx, dy, dz))
    if (this.shape === 'box') {
      return (
        Math.abs(local.x) <= this.halfExtents.x + 1e-6 &&
        Math.abs(local.y) <= this.halfExtents.y + 1e-6 &&
        Math.abs(local.z) <= this.halfExtents.z + 1e-6
      )
    }
    return local.length() <= this.boundingRadius + 1e-6
  }
}
