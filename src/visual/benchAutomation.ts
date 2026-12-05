import { Quat, Vec3 } from '../core/math64'
import { orientOnSurface } from '../game/camera/look'
import type { BenchmarkScenario } from '../app/feedback/VisualBenchmark'
import type { OnFoot } from '../scene/io/onFoot'
import type { CelestialBody } from '../world/celestial/CelestialBody'
import type { IoBuilding } from '../scene/io/building'

export interface BenchShipAnchor {
  body: { worldPos: Vec3 }
  direction: Vec3
  halfY: number
  hover: number
}

export interface BenchAutomationFlags {
  autoDive: boolean
  frameOnLanding: boolean
}

export interface IoBenchAutomationContext {
  body: CelestialBody
  anchor: BenchShipAnchor
  planetOffset: Vec3
  cameraPos: Vec3
  cameraRot: Quat
  yaw: number
  pitch: number
  onFoot: OnFoot
  building: IoBuilding
  flags: BenchAutomationFlags
  beginWalk: () => void
  placeShips: () => void
}

const tmp = new Vec3()
const forward = new Vec3()
const right = new Vec3()

export function resetBenchAutomation(ctx: IoBenchAutomationContext): void {
  ctx.onFoot.exit()
  ctx.flags.autoDive = false
  ctx.flags.frameOnLanding = false
  if (ctx.building.enabled) ctx.building.toggle()
}

export function tickBenchAutomation(
  scenario: BenchmarkScenario,
  elapsedSec: number,
  ctx: IoBenchAutomationContext,
): void {
  const { body, planetOffset } = ctx
  ctx.placeShips()

  switch (scenario) {
    case 'standing':
      setupBesideWreck(ctx)
      break
    case 'slow-walk':
      if (elapsedSec < 0.05) {
        setupBesideWreck(ctx)
        ctx.beginWalk()
      }
      if (ctx.onFoot.active) {
        ctx.onFoot.yaw += 1 / 60 * 0.12
        ctx.onFoot.step(1 / 60, 0.35, 0.85, body.worldPos, (dir) => body.getHeightAtDirection(dir), [], false, body.radius)
        ctx.cameraPos.copy(ctx.onFoot.cameraPos)
        ctx.cameraRot.copy(ctx.onFoot.cameraRot)
      }
      break
    case 'dive':
      if (elapsedSec < 0.05) {
        ctx.onFoot.exit()
        ctx.cameraPos.copy(planetOffset).addMut(new Vec3(0, 0, body.radius * 4.2))
        ctx.yaw = 0
        ctx.pitch = 0.35
        ctx.flags.autoDive = true
        ctx.flags.frameOnLanding = false
      }
      runOrbitalDive(ctx, 1 / 60)
      break
    case 'build':
      if (elapsedSec < 0.05) {
        setupBesideWreck(ctx)
        if (!ctx.building.enabled) ctx.building.toggle()
        ctx.building.select(2)
      }
      orbitCamera(ctx, elapsedSec, body.radius * 0.018, body.radius * 1.35)
      break
    case 'custom':
      setupBesideWreck(ctx)
      break
  }
}

function setupBesideWreck(ctx: IoBenchAutomationContext): void {
  const { body, anchor, cameraPos, cameraRot } = ctx
  const up = anchor.direction.clone().normalize()
  const height = body.getHeightAtDirection(up)
  tmp.copy(up).scaleMut(height + anchor.hover + anchor.halfY + 4)
  const stand = body.worldPos.add(tmp)
  cameraPos.copy(stand).addMut(new Vec3(-22, 8, 18))
  tmp.copy(stand).subMut(cameraPos)
  const radial = tmp.lengthSq() === 0 ? new Vec3(0, 0, 1) : tmp.normalize()
  ctx.yaw = 0
  ctx.pitch = 0.55
  cameraRot.copy(orientOnSurface(radial, ctx.yaw, ctx.pitch))
}

function orbitCamera(ctx: IoBenchAutomationContext, t: number, radius: number, altitude: number): void {
  const { body, cameraPos, cameraRot } = ctx
  const angle = t * 0.4
  tmp.set(Math.cos(angle) * radius, altitude, Math.sin(angle) * radius)
  const wreck = ctx.anchor.body.worldPos
  cameraPos.copy(wreck).addMut(tmp)
  tmp.copy(wreck).subMut(cameraPos)
  const radial = tmp.normalize()
  cameraRot.copy(orientOnSurface(radial, angle, 0.42))
}

function runOrbitalDive(ctx: IoBenchAutomationContext, dt: number): void {
  const { body, cameraPos, cameraRot, flags } = ctx
  tmp.copy(cameraPos).subMut(body.worldPos)
  let distance = tmp.length()
  if (distance === 0) tmp.set(0, 0, 1)
  else tmp.scaleMut(1 / distance)
  const radial = tmp
  cameraRot.copy(orientOnSurface(radial, ctx.yaw, ctx.pitch))
  const surface = body.getHeightAtDirection(radial)
  const altitude = distance - surface
  if (flags.autoDive && altitude > 12) {
    const dive = Math.min(altitude * 0.55, 2_800) * dt
    const step = Math.min(dive, altitude - 12)
    cameraPos.addMut(radial.scale(-step))
  }
}

export function benchCameraSpeedMps(prev: Vec3 | null, current: Vec3, dt: number): number {
  if (!prev || dt <= 0) return 0
  return prev.distance(current) / dt
}

export function benchAltitudeM(body: CelestialBody, cameraPos: Vec3): number {
  tmp.copy(cameraPos).subMut(body.worldPos)
  const distance = tmp.length() || 1
  tmp.scaleMut(1 / distance)
  return distance - body.getHeightAtDirection(tmp)
}