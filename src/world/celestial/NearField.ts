import { Vec3 } from '../../core/math64'
import { faceOfDirection, type FaceId } from './CubeSphere'
import { shellGrid } from './VoxelLod'
import { L3_WINDOW } from './VoxelShell'

/** 近处一块的边长，按 L3 格子计。大约几十米，走过去只补新块。 */
export const NEAR_CHUNK = 16

export interface NearChunk {
  face: FaceId
  cx: number
  cy: number
  i0: number
  j0: number
  size: number
}

export function nearChunkKey(chunk: NearChunk): string {
  return `${chunk.face}:${chunk.cx}:${chunk.cy}`
}

/**
 * 相机周围要留着的近处块。小步移动通常还是同一组，
 * 跨过一块边界时只多一块、少一块，不用把整层壳丢掉。
 */
export function nearChunksAround(cameraLocal: Vec3, radius: number): NearChunk[] {
  const distance = cameraLocal.length()
  if (distance === 0) return []
  const dir = cameraLocal.scale(1 / distance)
  const { face, u, v } = faceOfDirection(dir)
  const cells = shellGrid(radius).l3
  const i = Math.floor(((u + 1) / 2) * cells)
  const j = Math.floor(((v + 1) / 2) * cells)
  const reach = Math.floor(L3_WINDOW / 2)
  const c0 = Math.floor((i - reach) / NEAR_CHUNK)
  const c1 = Math.floor((i + reach - 1) / NEAR_CHUNK)
  const d0 = Math.floor((j - reach) / NEAR_CHUNK)
  const d1 = Math.floor((j + reach - 1) / NEAR_CHUNK)
  const chunks: NearChunk[] = []
  for (let cy = d0; cy <= d1; cy++) {
    for (let cx = c0; cx <= c1; cx++) {
      chunks.push({
        face,
        cx,
        cy,
        i0: cx * NEAR_CHUNK,
        j0: cy * NEAR_CHUNK,
        size: NEAR_CHUNK,
      })
    }
  }
  chunks.sort((a, b) => {
    const as = (a.i0 + a.size / 2 - i) ** 2 + (a.j0 + a.size / 2 - j) ** 2
    const bs = (b.i0 + b.size / 2 - i) ** 2 + (b.j0 + b.size / 2 - j) ** 2
    return as - bs
  })
  return chunks
}

/** 粗壳按 L2 分桶。人在近处走路时这个键不变，避免每走几十米就重做地平线。 */
export function surfaceCoverKey(signature: string, cameraLocal: Vec3, radius: number): string {
  const distance = cameraLocal.length()
  if (distance === 0) return `${signature}|cover|0`
  const dir = cameraLocal.scale(1 / distance)
  const { face, u, v } = faceOfDirection(dir)
  const cells = shellGrid(radius).l2
  const step = 8
  const i = Math.floor((((u + 1) / 2) * cells) / step)
  const j = Math.floor((((v + 1) / 2) * cells) / step)
  return `${signature}|cover|${face}:${i}:${j}`
}
