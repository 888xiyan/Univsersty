import { Vec3 } from '../../core/math64'
import { columnEdges, locateColumn, neighborDirection, tangentAway } from '../../physics/ColumnContact'
import { l3BlockSize } from '../celestial/VoxelLod'

export const CAPSULE_RADIUS = 0.35
export const CAPSULE_HEIGHT = 1.8
export const EYE_HEIGHT = 1.65
export const WALK_SPEED = 4.6

/** 体素体积。局部坐标里 (x,y,z) 占据 [x,x+1]³。推开在体积自己的格子里做，不要求局部 Y 贴着天顶。 */
export interface BlockVolume {
  worldToLocal(world: Vec3): Vec3
  localToWorld(local: Vec3): Vec3
  occupies(x: number, y: number, z: number): boolean
}

export function radialUp(feet: Vec3, planet: Vec3): Vec3 {
  const offset = feet.sub(planet)
  if (offset.lengthSq() === 0) return new Vec3(0, 1, 0)
  return offset.normalize()
}

export function plantOnSurface(
  point: Vec3,
  planet: Vec3,
  heightAt: (dir: Vec3) => number,
  maxLift = Number.POSITIVE_INFINITY,
): Vec3 {
  const offset = point.sub(planet)
  const dir = offset.lengthSq() === 0 ? new Vec3(0, 0, 1) : offset.normalize()
  const planted = planet.add(dir.scale(heightAt(dir)))
  const { east, north } = planarBasis(dir)
  let lift = 0
  for (const axis of [east, east.scale(-1), north, north.scale(-1)]) {
    const sample = planted.add(axis.scale(CAPSULE_RADIUS))
    const delta = sample.sub(planet)
    const distance = delta.length()
    if (distance === 0) continue
    const gap = heightAt(delta.scale(1 / distance)) - distance
    if (gap > lift && gap <= maxLift) lift = gap
  }
  return lift > 0 ? planted.add(dir.scale(lift)) : planted
}

export function planarBasis(up: Vec3): { east: Vec3; north: Vec3 } {
  const ref = Math.abs(up.y) > 0.9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)
  const east = up.cross(ref).normalize()
  const north = east.cross(up).normalize()
  return { east, north }
}

export function facing(up: Vec3, yaw: number): { forward: Vec3; right: Vec3 } {
  const { east, north } = planarBasis(up)
  const forward = north.scale(Math.cos(yaw)).add(east.scale(Math.sin(yaw)))
  const length = forward.length()
  const flat = length === 0 ? north : forward.scale(1 / length)
  const right = flat.cross(up)
  const rightLength = right.length()
  return { forward: flat, right: rightLength === 0 ? east : right.scale(1 / rightLength) }
}

export function yawToward(up: Vec3, forward: Vec3): number {
  const { east, north } = planarBasis(up)
  const flat = forward.sub(up.scale(forward.dot(up)))
  if (flat.lengthSq() < 1e-10) return 0
  const dir = flat.normalize()
  return Math.atan2(dir.dot(east), dir.dot(north))
}

/**
 * 松开按键就停，再贴回高度函数。撞到体素时沿最小穿透轴推开，矮台阶可以迈上去。
 * 没有水平输入时不会在切向上滑动。
 */
export function stepWalk(
  feet: Vec3,
  yaw: number,
  wishRight: number,
  wishForward: number,
  dt: number,
  planet: Vec3,
  heightAt: (dir: Vec3) => number,
  volumes: readonly BlockVolume[],
  surfaceRadius = 0,
): Vec3 {
  const up = radialUp(feet, planet)
  const face = facing(up, yaw)
  const wish = face.forward.scale(wishForward).add(face.right.scale(wishRight))
  let next = feet
  if (wish.lengthSq() > 0) next = feet.add(wish.normalize().scale(WALK_SPEED * dt))
  const maxLift = surfaceRadius > 0 ? l3BlockSize(surfaceRadius) * 1.01 : Number.POSITIVE_INFINITY
  next = plantOnSurface(next, planet, heightAt, maxLift)
  if (surfaceRadius > 0) next = keepFeetOnBlocks(next, planet, surfaceRadius, heightAt, maxLift)
  let supportUp = radialUp(next, planet)
  for (const volume of volumes) {
    next = resolveAgainst(next, supportUp, volume)
    supportUp = radialUp(next, planet)
  }
  if (supported(next, supportUp, volumes)) return next
  next = plantOnSurface(next, planet, heightAt, maxLift)
  if (surfaceRadius > 0) next = keepFeetOnBlocks(next, planet, surfaceRadius, heightAt, maxLift)
  return next
}

/** 脚可以迈上一块。再高的邻柱当成墙，把胶囊沿切面推回矮柱。 */
function keepFeetOnBlocks(
  feet: Vec3,
  planet: Vec3,
  surfaceRadius: number,
  heightAt: (dir: Vec3) => number,
  maxLift: number,
): Vec3 {
  const block = l3BlockSize(surfaceRadius)
  let point = feet
  for (let pass = 0; pass < 4; pass++) {
    const offset = point.sub(planet)
    const dist = offset.length()
    if (dist === 0) break
    const dir = offset.scale(1 / dist)
    const hit = locateColumn(dir, surfaceRadius)
    const here = heightAt(dir)
    let bestGap = Infinity
    let push = new Vec3()
    for (const edge of columnEdges(hit)) {
      if (edge.gap >= CAPSULE_RADIUS || edge.gap >= bestGap) continue
      const neighbor = neighborDirection(hit, edge.di, edge.dj)
      if (heightAt(neighbor) <= here + block * 1.01) continue
      const away = tangentAway(dir, neighbor)
      if (away.lengthSq() === 0) continue
      bestGap = edge.gap
      push = away.scale(CAPSULE_RADIUS - edge.gap + 0.02)
    }
    if (!Number.isFinite(bestGap)) break
    point = plantOnSurface(point.add(push), planet, heightAt, maxLift)
  }
  return point
}

export function pointBlocked(point: Vec3, volumes: readonly BlockVolume[]): boolean {
  for (const volume of volumes) {
    const local = volume.worldToLocal(point)
    if (volume.occupies(Math.floor(local.x), Math.floor(local.y), Math.floor(local.z))) return true
  }
  return false
}

/** 眼睛落在外壳包围盒里、而且该格不是实心，就算进舱。 */
export function hollowInterior(
  local: Vec3,
  bounds: { min: readonly number[]; max: readonly number[] },
  solid: (x: number, y: number, z: number) => boolean,
): boolean {
  if (local.x < bounds.min[0] || local.y < bounds.min[1] || local.z < bounds.min[2]) return false
  if (local.x >= bounds.max[0] || local.y >= bounds.max[1] || local.z >= bounds.max[2]) return false
  return !solid(Math.floor(local.x), Math.floor(local.y), Math.floor(local.z))
}

export function pushCapsule(
  feet: Vec3,
  radius: number,
  height: number,
  solid: (x: number, y: number, z: number) => boolean,
): Vec3 {
  let x = feet.x
  let y = feet.y
  let z = feet.z
  for (let attempt = 0; attempt < 6; attempt++) {
    const pick = smallestPush(x, y, z, radius, height, solid)
    if (!pick) break
    if (pick.axis === 'x') x += pick.delta
    else if (pick.axis === 'y') y += pick.delta
    else z += pick.delta
  }
  return new Vec3(x, y, z)
}

function resolveAgainst(feet: Vec3, _up: Vec3, volume: BlockVolume): Vec3 {
  const local = volume.worldToLocal(feet)
  const pushed = pushCapsule(local, CAPSULE_RADIUS, CAPSULE_HEIGHT, volume.occupies.bind(volume))
  return volume.localToWorld(pushed)
}

function supported(feet: Vec3, up: Vec3, volumes: readonly BlockVolume[]): boolean {
  const below = feet.sub(up.scale(0.12))
  for (const volume of volumes) {
    const local = volume.worldToLocal(below)
    if (volume.occupies(Math.floor(local.x), Math.floor(local.y), Math.floor(local.z))) return true
  }
  return false
}

function smallestPush(
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  solid: (x: number, y: number, z: number) => boolean,
): { axis: 'x' | 'y' | 'z'; delta: number; pen: number } | null {
  const x0 = x - radius
  const x1 = x + radius
  const y0 = y
  const y1 = y + height
  const z0 = z - radius
  const z1 = z + radius
  let best: { axis: 'x' | 'y' | 'z'; delta: number; pen: number } | null = null
  for (let ix = Math.floor(x0); ix <= Math.floor(x1 - 1e-6); ix++) {
    for (let iy = Math.floor(y0); iy <= Math.floor(y1 - 1e-6); iy++) {
      for (let iz = Math.floor(z0); iz <= Math.floor(z1 - 1e-6); iz++) {
        if (!solid(ix, iy, iz)) continue
        const penX = Math.min(x1, ix + 1) - Math.max(x0, ix)
        const penY = Math.min(y1, iy + 1) - Math.max(y0, iy)
        const penZ = Math.min(z1, iz + 1) - Math.max(z0, iz)
        if (penX <= 0 || penY <= 0 || penZ <= 0) continue
        const options = [
          { axis: 'x' as const, pen: penX, delta: x < ix + 0.5 ? -penX : penX },
          { axis: 'y' as const, pen: penY, delta: y + height * 0.5 < iy + 0.5 ? -penY : penY },
          { axis: 'z' as const, pen: penZ, delta: z < iz + 0.5 ? -penZ : penZ },
        ].sort((a, b) => a.pen - b.pen)
        let pick = options[0]!
        if (pick.axis === 'y' && pick.delta > 0 && pick.pen > 1.05) {
          const sideways = options.find((option) => option.axis !== 'y')
          if (sideways) pick = sideways
        }
        if (!best || pick.pen < best.pen) best = pick
      }
    }
  }
  return best
}
