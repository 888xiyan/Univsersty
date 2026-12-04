import { Quat, Vec3 } from '../math64'
import type { SpaceContainer } from './SpaceContainer'

const offset = new Vec3()
const carried = new Vec3()
const omegaTerm = new Vec3()

/**
 * 把实体挂到新父节点下，保持调用前的世界位置、世界旋转和世界速度。
 * 调用前父链的 world* 必须已经更新。
 * newParent 为 null 表示挂到惯性世界（无父节点）。
 */
export function reparent(entity: SpaceContainer, newParent: SpaceContainer | null): void {
  if (entity.parent === newParent) return

  const worldPos = entity.worldPos.clone()
  const worldRot = entity.worldRot.clone()
  const worldVel = entity.worldVel.clone()
  const worldAngVel = entity.worldAngVel.clone()

  if (newParent) newParent.addChild(entity)
  else entity.parent?.removeChild(entity)

  writeLocalFromWorld(entity, newParent, worldPos, worldRot, worldVel, worldAngVel)
  entity.worldPos.copy(worldPos)
  entity.worldRot.copy(worldRot)
  entity.worldVel.copy(worldVel)
  entity.worldAngVel.copy(worldAngVel)
}

/** 父节点不变时，把已经写好的世界位姿折回局部。调用前世界变换要是这一帧的结果。 */
export function commitWorldPose(entity: SpaceContainer): void {
  writeLocalFromWorld(entity, entity.parent, entity.worldPos, entity.worldRot, entity.worldVel, entity.worldAngVel)
}

function writeLocalFromWorld(
  entity: SpaceContainer,
  parent: SpaceContainer | null,
  worldPos: Vec3,
  worldRot: Quat,
  worldVel: Vec3,
  worldAngVel: Vec3,
): void {
  if (!parent) {
    entity.localPos.copy(worldPos)
    entity.localRot.copy(worldRot)
    entity.localVel.copy(worldVel)
    worldRot.clone().invert().rotateInto(worldAngVel, entity.localAngVel)
    return
  }

  parent.worldRot.clone().invert().rotateInto(offset.copy(worldPos).subMut(parent.worldPos), entity.localPos)
  entity.localRot.copy(parent.worldRot).invertMut().multiply(worldRot)

  offset.copy(worldPos).subMut(parent.worldPos)
  parent.worldAngVel.crossInto(offset, omegaTerm)
  carried.copy(worldVel).subMut(parent.worldVel).subMut(omegaTerm)
  parent.worldRot.clone().invert().rotateInto(carried, entity.localVel)

  carried.copy(worldAngVel).subMut(parent.worldAngVel)
  worldRot.clone().invert().rotateInto(carried, entity.localAngVel)
}

function isInSubtree(root: SpaceContainer, node: SpaceContainer): boolean {
  if (root === node) return true
  for (const child of root.children) {
    if (isInSubtree(child, node)) return true
  }
  return false
}

function rankRadius(container: SpaceContainer): number {
  return container.infinite ? Number.POSITIVE_INFINITY : container.boundingRadius
}

/** 选择包含 probe 的最小容器。根节点应标记 infinite。 */
export function desiredParent(
  entity: SpaceContainer,
  universe: SpaceContainer,
  probeWorld: Vec3,
): SpaceContainer {
  let best = universe
  let bestRadius = Number.POSITIVE_INFINITY
  const stack: SpaceContainer[] = [universe]
  while (stack.length > 0) {
    const candidate = stack.pop()!
    for (const child of candidate.children) stack.push(child)
    if (candidate === entity || isInSubtree(entity, candidate)) continue
    if (!candidate.containsWorldPoint(probeWorld)) continue
    const radius = rankRadius(candidate)
    if (radius < bestRadius) {
      best = candidate
      bestRadius = radius
    }
  }
  return best
}

/** 重力“上”方向。零重力时保持世界 +Y，供出舱后的姿态插值。 */
export function gravityUp(container: SpaceContainer, atWorld: Vec3, out = new Vec3()): Vec3 {
  if (container.gravity.type === 'planar') {
    return container.worldRot.rotateInto(new Vec3(0, 1, 0), out).normalizeMut()
  }
  if (container.gravity.type === 'spherical') {
    out.copy(atWorld).subMut(container.worldPos)
    if (out.lengthSq() === 0) return out.set(0, 1, 0)
    return out.normalizeMut()
  }
  return out.set(0, 1, 0)
}

/** 在 duration 秒内把 current 朝 target 推进一步，并重新归一化。 */
export function stepUp(current: Vec3, target: Vec3, dt: number, duration = 0.5): Vec3 {
  const t = duration <= 0 ? 1 : Math.min(1, dt / duration)
  return current.lerp(target, t).normalize()
}
