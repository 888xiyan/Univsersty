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
