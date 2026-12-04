import { Quat, Vec3 } from '../core/math64'

export interface Aabb {
  minX: number
  minY: number
  minZ: number
  maxX: number
  maxY: number
  maxZ: number
}

export function aabbOverlap(a: Aabb, b: Aabb): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY && a.minZ <= b.maxZ && a.maxZ >= b.minZ
}

export function boxCorners(half: Vec3): Vec3[] {
  const corners: Vec3[] = []
  for (const x of [-half.x, half.x]) {
    for (const y of [-half.y, half.y]) {
      for (const z of [-half.z, half.z]) corners.push(new Vec3(x, y, z))
    }
  }
  return corners
}

export function cornersAabb(corners: readonly Vec3[]): Aabb {
  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity
  for (const corner of corners) {
    minX = Math.min(minX, corner.x)
    minY = Math.min(minY, corner.y)
    minZ = Math.min(minZ, corner.z)
    maxX = Math.max(maxX, corner.x)
    maxY = Math.max(maxY, corner.y)
    maxZ = Math.max(maxZ, corner.z)
  }
  return { minX, minY, minZ, maxX, maxY, maxZ }
}

export interface CornerPush {
  position: Vec3
  pushed: boolean
  clearVelocity: boolean
}

/**
 * 粗筛用世界 AABB。相交后只查 8 个角点。
 * 角点落进实心格就沿最近的面推出 1 格，并要求速度清零。
 */
export function pushVehicleCorners(
  position: Vec3,
  rotation: Quat,
  corners: readonly Vec3[],
  blockSize: number,
  occupies: (x: number, y: number, z: number) => boolean,
  worldToLocal: (point: Vec3) => Vec3,
  localToWorld: (point: Vec3) => Vec3,
  filter: Aabb | null,
): CornerPush {
  const worldCorners = corners.map((corner) => position.add(rotation.rotate(corner)))
  if (filter && !aabbOverlap(filter, cornersAabb(worldCorners))) {
    return { position: position.clone(), pushed: false, clearVelocity: false }
  }
  for (const corner of hullSamples(corners)) {
    const world = position.add(rotation.rotate(corner))
    const local = worldToLocal(world)
    const ix = Math.floor(local.x / blockSize)
    const iy = Math.floor(local.y / blockSize)
    const iz = Math.floor(local.z / blockSize)
    if (!occupies(ix, iy, iz)) continue
    const fx = local.x / blockSize - ix
    const fy = local.y / blockSize - iy
    const fz = local.z / blockSize - iz
    const faces = [
      { axis: 'x' as const, pen: fx, sign: -1 },
      { axis: 'x' as const, pen: 1 - fx, sign: 1 },
      { axis: 'y' as const, pen: fy, sign: -1 },
      { axis: 'y' as const, pen: 1 - fy, sign: 1 },
      { axis: 'z' as const, pen: fz, sign: -1 },
      { axis: 'z' as const, pen: 1 - fz, sign: 1 },
    ].sort((a, b) => a.pen - b.pen)
    const face = faces[0]!
    const delta = new Vec3()
    if (face.axis === 'x') delta.x = face.sign * blockSize
    else if (face.axis === 'y') delta.y = face.sign * blockSize
    else delta.z = face.sign * blockSize
    const shifted = localToWorld(local.add(delta)).sub(localToWorld(local))
    return { position: position.add(shifted), pushed: true, clearVelocity: true }
  }
  return { position: position.clone(), pushed: false, clearVelocity: false }
}

/** 角点之外再查车体中心和六个面心。角点在空格里、肚子已经进墙时也能被推出来。 */
function hullSamples(corners: readonly Vec3[]): Vec3[] {
  if (corners.length === 0) return []
  let x = 0
  let y = 0
  let z = 0
  for (const corner of corners) {
    x += corner.x
    y += corner.y
    z += corner.z
  }
  const inv = 1 / corners.length
  const center = new Vec3(x * inv, y * inv, z * inv)
  let hx = 0
  let hy = 0
  let hz = 0
  for (const corner of corners) {
    hx = Math.max(hx, Math.abs(corner.x - center.x))
    hy = Math.max(hy, Math.abs(corner.y - center.y))
    hz = Math.max(hz, Math.abs(corner.z - center.z))
  }
  const samples = [...corners, center]
  if (hx === 0 && hy === 0 && hz === 0) return samples
  samples.push(
    new Vec3(center.x + hx, center.y, center.z),
    new Vec3(center.x - hx, center.y, center.z),
    new Vec3(center.x, center.y + hy, center.z),
    new Vec3(center.x, center.y - hy, center.z),
    new Vec3(center.x, center.y, center.z + hz),
    new Vec3(center.x, center.y, center.z - hz),
  )
  return samples
}
