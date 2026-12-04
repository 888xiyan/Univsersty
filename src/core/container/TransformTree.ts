import { Vec3 } from '../math64'
import type { SpaceContainer } from './SpaceContainer'

const rotated = new Vec3()
const tangential = new Vec3()

/**
 * 自根向下传播世界变换。
 * worldVel = v_parent + R_parent * localVel + ω_parent × r
 * 角速度项让旋转舱室内的出舱速度连续。
 */
export function updateTransforms(node: SpaceContainer, parent: SpaceContainer | null = null): void {
  if (!parent) {
    node.worldPos.copy(node.localPos)
    node.worldRot.copy(node.localRot)
    node.worldVel.copy(node.localVel)
    node.worldRot.rotateInto(node.localAngVel, node.worldAngVel)
  } else {
    node.worldRot.copy(parent.worldRot).multiply(node.localRot)
    parent.worldRot.rotateInto(node.localPos, rotated)
    node.worldPos.copy(parent.worldPos).addMut(rotated)
    parent.worldRot.rotateInto(node.localVel, node.worldVel)
    node.worldVel.addMut(parent.worldVel)
    parent.worldAngVel.crossInto(rotated, tangential)
    node.worldVel.addMut(tangential)
    node.worldRot.rotateInto(node.localAngVel, node.worldAngVel)
    node.worldAngVel.addMut(parent.worldAngVel)
  }

  for (const child of node.children) updateTransforms(child, node)
}
