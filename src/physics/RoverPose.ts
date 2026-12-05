import { Quat, Vec3 } from '../core/math64'
import { pushSamplesFromColumns } from './ColumnContact'

export interface RoverSpec {
  wheelbase: number
  track: number
  ride: number
}

export interface RoverPose {
  position: Vec3
  rotation: Quat
}

/**
 * 四轮采样高度函数，用前后、左右高度差把车体俯仰和横滚贴到坡上。
 * 车体再沿拟合出的上方向抬到轮子贴地。
 */
export function poseRover(
  planet: Vec3,
  heightAt: (dir: Vec3) => number,
  anchor: Vec3,
  yaw: number,
  spec: RoverSpec,
): RoverPose {
  let cursor = anchor
  let pose = poseOnce(planet, heightAt, cursor, yaw, spec)
  for (let pass = 0; pass < 3; pass++) {
    cursor = pose.position
    pose = poseOnce(planet, heightAt, cursor, yaw, spec)
  }
  return pose
}

function poseOnce(
  planet: Vec3,
  heightAt: (dir: Vec3) => number,
  anchor: Vec3,
  yaw: number,
  spec: RoverSpec,
): RoverPose {
  const offset = anchor.sub(planet)
  const up0 = offset.lengthSq() === 0 ? new Vec3(0, 1, 0) : offset.normalize()
  const { east, north } = tangent(up0)
  const heading = north.scale(Math.cos(yaw)).add(east.scale(Math.sin(yaw)))
  const forward = heading.lengthSq() === 0 ? north : heading.normalize()
  const right = forward.cross(up0)
  const rightN = right.lengthSq() === 0 ? east : right.normalize()
  const samples = [
    anchor.add(forward.scale(spec.wheelbase / 2)).add(rightN.scale(-spec.track / 2)),
    anchor.add(forward.scale(spec.wheelbase / 2)).add(rightN.scale(spec.track / 2)),
    anchor.add(forward.scale(-spec.wheelbase / 2)).add(rightN.scale(-spec.track / 2)),
    anchor.add(forward.scale(-spec.wheelbase / 2)).add(rightN.scale(spec.track / 2)),
  ]
  const contacts = samples.map((point) => {
    const dir = point.sub(planet)
    const length = dir.length()
    const normal = length === 0 ? up0 : dir.scale(1 / length)
    return planet.add(normal.scale(heightAt(normal)))
  })
  const front = contacts[0]!.add(contacts[1]!).scale(0.5)
  const rear = contacts[2]!.add(contacts[3]!).scale(0.5)
  const left = contacts[0]!.add(contacts[2]!).scale(0.5)
  const rightMid = contacts[1]!.add(contacts[3]!).scale(0.5)
  let ahead = front.sub(rear)
  ahead = ahead.lengthSq() < 1e-8 ? forward : ahead.normalize()
  let side = rightMid.sub(left)
  side = side.lengthSq() < 1e-8 ? rightN : side.normalize()
  let up = side.cross(ahead)
  if (up.lengthSq() < 1e-8 || up.dot(up0) < 0) up = ahead.cross(side)
  const upN = up.lengthSq() === 0 ? up0 : up.normalize()
  const flat = ahead.sub(upN.scale(ahead.dot(upN)))
  const nose = flat.lengthSq() === 0 ? forward : flat.normalize()
  const back = nose.scale(-1)
  const rightUnit = upN.cross(back)
  const rightN2 = rightUnit.lengthSq() === 0 ? rightN : rightUnit.normalize()
  const upright = back.cross(rightN2).normalize()
  const rotation = Quat.fromBasis(rightN2, upright, back)
  const mid = contacts[0]!.add(contacts[1]!).add(contacts[2]!).add(contacts[3]!).scale(0.25)
  const raised = mid.add(upright.scale(spec.ride))
  return { position: plantWheels(raised, rotation, spec, planet, heightAt), rotation }
}

function plantWheels(
  position: Vec3,
  rotation: Quat,
  spec: RoverSpec,
  planet: Vec3,
  heightAt: (dir: Vec3) => number,
): Vec3 {
  const wheels = roverContactPoints(spec)
  let gap = Infinity
  let dir = new Vec3(0, 1, 0)
  for (const wheel of wheels) {
    const point = position.add(rotation.rotate(wheel))
    const offset = point.sub(planet)
    const distance = offset.length()
    if (distance === 0) continue
    const normal = offset.scale(1 / distance)
    const signed = distance - heightAt(normal)
    if (signed < gap) {
      gap = signed
      dir = normal
    }
  }
  if (!Number.isFinite(gap)) return position
  return position.add(dir.scale(-gap))
}

export function stepRover(
  position: Vec3,
  yaw: number,
  speed: number,
  throttle: number,
  turn: number,
  dt: number,
  planet: Vec3,
  heightAt: (dir: Vec3) => number,
  spec: RoverSpec,
  surfaceRadius = 0,
): { position: Vec3; yaw: number; speed: number; rotation: Quat } {
  const nextYaw = yaw + turn * dt
  const nextSpeed = (speed + throttle * 14 * dt) * Math.exp(-dt * 1.4)
  const posed = poseRover(planet, heightAt, position, nextYaw, spec)
  const forward = posed.rotation.rotate(new Vec3(0, 0, -1))
  const anchor = posed.position.add(forward.scale(nextSpeed * dt))
  const stuck = poseRover(planet, heightAt, anchor, nextYaw, spec)
  let parked = stuck.position
  if (surfaceRadius > 0) {
    parked = pushSamplesFromColumns(parked, stuck.rotation, roverContactPoints(spec), planet, surfaceRadius, heightAt, 0)
  }
  return { position: parked, yaw: nextYaw, speed: nextSpeed, rotation: stuck.rotation }
}

function roverContactPoints(spec: RoverSpec): Vec3[] {
  const belly = -spec.ride + 0.15
  return [
    new Vec3(-spec.track / 2, -spec.ride, -spec.wheelbase / 2),
    new Vec3(spec.track / 2, -spec.ride, -spec.wheelbase / 2),
    new Vec3(-spec.track / 2, -spec.ride, spec.wheelbase / 2),
    new Vec3(spec.track / 2, -spec.ride, spec.wheelbase / 2),
    new Vec3(0, belly, 0),
    new Vec3(0, belly, spec.wheelbase * 0.25),
    new Vec3(0, belly, -spec.wheelbase * 0.25),
  ]
}

function tangent(up: Vec3): { east: Vec3; north: Vec3 } {
  const ref = Math.abs(up.y) > 0.9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)
  const east = up.cross(ref).normalize()
  const north = east.cross(up).normalize()
  return { east, north }
}
