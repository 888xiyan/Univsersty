import { Quat, Vec3 } from '../core/math64'
import { lookRotation } from '../game/camera/look'
import { columnSeparation } from './ColumnContact'
import { probeWorld, type ContactProbe } from './ContactProbes'

export const LAND_CLEARANCE = 0.35
export const HARD_LANDING_SPEED = 22
export const FLIGHT_GRAVITY = 9
export const THRUST_ACCEL = 36

export interface FlightState {
  position: Vec3
  velocity: Vec3
  rotation: Quat
  shield: number
}

export interface FlightInput {
  thrust: number
  pitch: number
  yaw: number
  roll: number
}

export interface FlightWorld {
  planetPos: Vec3 | null
  heightAt: ((dir: Vec3) => number) | null
  gravity: number
  /** 有半径时，接触按方块柱的顶和侧壁推出，而不是只沿径向抬。 */
  surfaceRadius?: number
}

export interface FlightStep {
  position: Vec3
  velocity: Vec3
  rotation: Quat
  shield: number
  grounded: boolean
  impact: number
  log: string | null
}

/**
 * 推力加在机头方向，惯性一直留着。
 * 着陆只看接触探针和高度函数。穿进地表时沿接触法线推出，并把机头从坡里收回。
 */
export function stepFlight(
  state: FlightState,
  input: FlightInput,
  dt: number,
  world: FlightWorld,
  probes: readonly ContactProbe[],
): FlightStep {
  const position = state.position.clone()
  const velocity = state.velocity.clone()
  let rotation = state.rotation.clone()
  let shield = state.shield
  if (input.pitch !== 0) rotation = rotation.multiplyNew(Quat.fromAxisAngle(new Vec3(1, 0, 0), input.pitch * dt))
  if (input.yaw !== 0) rotation = rotation.multiplyNew(Quat.fromAxisAngle(new Vec3(0, 1, 0), input.yaw * dt))
  if (input.roll !== 0) rotation = rotation.multiplyNew(Quat.fromAxisAngle(new Vec3(0, 0, 1), input.roll * dt))

  const forward = rotation.rotate(new Vec3(0, 0, -1))
  if (input.thrust !== 0) velocity.addMut(forward.scale(THRUST_ACCEL * input.thrust * dt))

  let radial = new Vec3(0, 1, 0)
  if (world.planetPos && world.gravity !== 0) {
    const offset = position.sub(world.planetPos)
    if (offset.lengthSq() > 0) {
      radial = offset.normalize()
      velocity.addMut(radial.scale(-world.gravity * dt))
    }
  }
  position.addMut(velocity.scale(dt))

  let grounded = false
  let impact = 0
  let log: string | null = null
  if (world.planetPos && world.heightAt && (world.surfaceRadius ?? 0) > 0) {
    const surfaceRadius = world.surfaceRadius ?? 0
    for (let pass = 0; pass < 6; pass++) {
      let worstDepth = 0
      let worstDelta = new Vec3()
      let worstNormal = radial
      for (const probe of probes) {
        const point = probeWorld(position, rotation, probe)
        const push = columnSeparation(point, world.planetPos, surfaceRadius, world.heightAt, LAND_CLEARANCE)
        if (push.depth <= worstDepth) continue
        worstDepth = push.depth
        worstDelta = push.point.sub(point)
        worstNormal = push.normal
      }
      if (worstDepth <= 1e-4) break
      grounded = true
      position.addMut(worstDelta)
      rotation = alignHull(rotation, worstNormal)
      const inward = -velocity.dot(worstNormal)
      if (inward > 0) {
        impact = Math.max(impact, inward)
        velocity.addMut(worstNormal.scale(inward))
        if (inward >= HARD_LANDING_SPEED && pass === 0) {
          const damage = Math.min(40, (inward - HARD_LANDING_SPEED) * 0.8)
          shield = Math.max(0, shield - damage)
          log = `硬着陆 ${inward.toFixed(0)} m/s，护盾 ${shield.toFixed(0)}`
        }
        velocity.scaleMut(0.82)
      }
    }
  } else if (world.planetPos && world.heightAt) {
    for (let pass = 0; pass < 4; pass++) {
      let worst = 0
      let worstDir = radial
      for (const probe of probes) {
        const point = probeWorld(position, rotation, probe)
        const offset = point.sub(world.planetPos)
        const distance = offset.length()
        if (distance === 0) continue
        const dir = offset.scale(1 / distance)
        const penetration = world.heightAt(dir) + LAND_CLEARANCE - distance
        if (penetration > worst) {
          worst = penetration
          worstDir = dir
        }
      }
      if (worst <= 0) break
      grounded = true
      position.addMut(worstDir.scale(worst))
      rotation = alignHull(rotation, worstDir)
      const inward = -velocity.dot(worstDir)
      if (inward > 0) {
        impact = Math.max(impact, inward)
        velocity.addMut(worstDir.scale(inward))
        if (inward >= HARD_LANDING_SPEED && pass === 0) {
          const damage = Math.min(40, (inward - HARD_LANDING_SPEED) * 0.8)
          shield = Math.max(0, shield - damage)
          log = `硬着陆 ${inward.toFixed(0)} m/s，护盾 ${shield.toFixed(0)}`
        }
        velocity.scaleMut(0.82)
      }
    }
  }

  return { position, velocity, rotation, shield, grounded, impact, log }
}

/** 保留航向，把俯仰和横滚收到接触法线上。只在探针还埋着的时候收，离地后玩家仍能抬头。 */
function alignHull(rotation: Quat, normal: Vec3): Quat {
  const n = normal.lengthSq() === 0 ? new Vec3(0, 1, 0) : normal.normalize()
  const forward = rotation.rotate(new Vec3(0, 0, -1))
  const flat = forward.sub(n.scale(forward.dot(n)))
  if (flat.lengthSq() < 1e-8) return rotation
  return new Quat().slerp(rotation, lookRotation(n, flat), 0.55)
}
