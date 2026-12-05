import { Quat, Vec3 } from '../core/math64'
import { directionOnSphere, faceOfDirection, type FaceId } from '../world/celestial/CubeSphere'
import { l3BlockSize, shellGrid } from '../world/celestial/VoxelLod'

export interface ColumnHit {
  face: FaceId
  cells: number
  meters: number
  i: number
  j: number
  fracI: number
  fracJ: number
}

export interface ColumnEdge {
  di: number
  dj: number
  gap: number
}

export interface ColumnPush {
  point: Vec3
  normal: Vec3
  depth: number
}

/** 方向落在哪一根方块柱上，以及离四条边还有多远。 */
export function locateColumn(dir: Vec3, surfaceRadius: number): ColumnHit {
  const grid = shellGrid(surfaceRadius)
  const { face, u, v } = faceOfDirection(dir)
  const cells = grid.l3
  const fu = ((u + 1) / 2) * cells
  const fv = ((v + 1) / 2) * cells
  const i = Math.floor(fu)
  const j = Math.floor(fv)
  return { face, cells, meters: grid.fineBlock, i, j, fracI: fu - i, fracJ: fv - j }
}

export function columnEdges(hit: ColumnHit): ColumnEdge[] {
  return [
    { di: -1, dj: 0, gap: hit.fracI * hit.meters },
    { di: 1, dj: 0, gap: (1 - hit.fracI) * hit.meters },
    { di: 0, dj: -1, gap: hit.fracJ * hit.meters },
    { di: 0, dj: 1, gap: (1 - hit.fracJ) * hit.meters },
  ]
}

export function neighborDirection(hit: ColumnHit, di: number, dj: number): Vec3 {
  const u = -1 + ((hit.i + di + 0.5) / hit.cells) * 2
  const v = -1 + ((hit.j + dj + 0.5) / hit.cells) * 2
  return directionOnSphere(hit.face, u, v)
}

/** 从邻柱指向当前方向，去掉径向，留在切面上。 */
export function tangentAway(here: Vec3, neighbor: Vec3): Vec3 {
  const away = here.sub(neighbor)
  const flat = away.sub(here.scale(away.dot(here)))
  if (flat.lengthSq() < 1e-10) return new Vec3()
  return flat.normalize()
}

/**
 * 点在方块柱里面时，沿穿透更浅的一面推出去。
 * 贴着柱顶时往上抬；旁边的柱子高出超过一块时，从侧壁推开，不把人抬上悬崖。
 */
export function columnSeparation(
  point: Vec3,
  planet: Vec3,
  surfaceRadius: number,
  heightAt: (dir: Vec3) => number,
  clearance: number,
): ColumnPush {
  const offset = point.sub(planet)
  const dist = offset.length()
  if (dist === 0 || !(surfaceRadius > 0)) return { point, normal: new Vec3(0, 1, 0), depth: 0 }
  const dir = offset.scale(1 / dist)
  const top = heightAt(dir)
  const radialPen = top + clearance - dist
  if (radialPen <= 1e-6) return { point, normal: dir, depth: 0 }
  const hit = locateColumn(dir, surfaceRadius)
  const block = l3BlockSize(surfaceRadius)
  let sideGap = Infinity
  let sideDir = dir
  for (const edge of columnEdges(hit)) {
    const neighbor = neighborDirection(hit, edge.di, edge.dj)
    if (top <= heightAt(neighbor) + block * 1.01) continue
    const away = tangentAway(dir, neighbor)
    if (away.lengthSq() === 0 || edge.gap >= sideGap) continue
    sideGap = edge.gap
    sideDir = away.scale(-1)
  }
  const onTop = radialPen <= Math.max(clearance + 0.05, block * 0.5)
  if (!Number.isFinite(sideGap) || onTop || radialPen <= sideGap) {
    return { point: point.add(dir.scale(radialPen)), normal: dir, depth: radialPen }
  }
  const depth = sideGap + 0.02
  return { point: point.add(sideDir.scale(depth)), normal: sideDir, depth }
}

/** 载具上的采样点进了方块柱，就把整辆车沿最深的那一下推出去。 */
export function pushSamplesFromColumns(
  position: Vec3,
  rotation: Quat,
  samples: readonly Vec3[],
  planet: Vec3,
  surfaceRadius: number,
  heightAt: (dir: Vec3) => number,
  clearance: number,
): Vec3 {
  let next = position
  for (let pass = 0; pass < 4; pass++) {
    let worst = new Vec3()
    let worstLen = 0
    for (const sample of samples) {
      const world = next.add(rotation.rotate(sample))
      const push = columnSeparation(world, planet, surfaceRadius, heightAt, clearance)
      const delta = push.point.sub(world)
      const len = delta.lengthSq()
      if (len > worstLen) {
        worst = delta
        worstLen = len
      }
    }
    if (worstLen < 1e-8) break
    next = next.add(worst)
  }
  return next
}
