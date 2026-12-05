import { Vec3 } from '../../core/math64'

/** 0 +X, 1 -X, 2 +Y, 3 -Y, 4 +Z, 5 -Z。u、v 在 [-1, 1]。 */
export type FaceId = 0 | 1 | 2 | 3 | 4 | 5

export const FACE_IDS: readonly FaceId[] = [0, 1, 2, 3, 4, 5]

const cubeScratch = new Vec3()

export function cubePosition(face: FaceId, u: number, v: number, out = new Vec3()): Vec3 {
  switch (face) {
    case 0:
      return out.set(1, v, -u)
    case 1:
      return out.set(-1, v, u)
    case 2:
      return out.set(u, 1, -v)
    case 3:
      return out.set(u, -1, v)
    case 4:
      return out.set(u, v, 1)
    case 5:
      return out.set(-u, v, -1)
    default:
      return out.set(0, 0, 1)
  }
}

export function faceDirection(face: FaceId, u: number, v: number, out = new Vec3()): Vec3 {
  cubePosition(face, u, v, cubeScratch)
  const len = cubeScratch.length()
  return out.copy(cubeScratch).scaleMut(len === 0 ? 0 : 1 / len)
}

/** u、v 可以越出 [-1, 1]，先投回立方体表面再归一化，用来跨过立方体面的接缝。 */
export function directionOnSphere(face: FaceId, u: number, v: number, out = new Vec3()): Vec3 {
  cubePosition(face, u, v, out)
  const dominant = Math.max(Math.abs(out.x), Math.abs(out.y), Math.abs(out.z))
  if (dominant > 1) out.scaleMut(1 / dominant)
  const len = out.length()
  if (len === 0) return out.set(0, 0, 1)
  return out.scaleMut(1 / len)
}

/** 球面方向落在哪一面，以及该面上的 u、v。 */
export function faceOfDirection(dir: Vec3): { face: FaceId; u: number; v: number } {
  const ax = Math.abs(dir.x)
  const ay = Math.abs(dir.y)
  const az = Math.abs(dir.z)
  let face: FaceId
  if (ax >= ay && ax >= az) face = dir.x >= 0 ? 0 : 1
  else if (ay >= ax && ay >= az) face = dir.y >= 0 ? 2 : 3
  else face = dir.z >= 0 ? 4 : 5
  const dominant = face === 0 ? dir.x : face === 1 ? -dir.x : face === 2 ? dir.y : face === 3 ? -dir.y : face === 4 ? dir.z : -dir.z
  const inv = dominant === 0 ? 0 : 1 / dominant
  const x = dir.x * inv
  const y = dir.y * inv
  const z = dir.z * inv
  switch (face) {
    case 0:
      return { face, u: -z, v: y }
    case 1:
      return { face, u: z, v: y }
    case 2:
      return { face, u: x, v: -z }
    case 3:
      return { face, u: x, v: z }
    case 4:
      return { face, u: x, v: y }
    default:
      return { face, u: -x, v: y }
  }
}
