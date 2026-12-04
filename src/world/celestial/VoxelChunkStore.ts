import { Vec3 } from '../../core/math64'

interface VoxelColumn {
  x: number
  y: number
  z: number
  height: number
}

const FULL = 0.02
const EDGE = 0.08

/**
 * 近地体素柱。没有记录时，高度查询继续用宏观噪声。
 * 方向很近时用柱高，边界带里和宏观高度混合。
 */
export class VoxelChunkStore {
  readonly chunks = new Map<string, number>()
  private readonly columns: VoxelColumn[] = []

  get size(): number {
    return this.chunks.size
  }

  setColumn(dir: Vec3, height: number): void {
    const n = dir.lengthSq() === 0 ? new Vec3(0, 1, 0) : dir.normalize()
    const column = { x: n.x, y: n.y, z: n.z, height }
    this.columns.push(column)
    this.chunks.set(String(this.columns.length), height)
  }

  /** 最近的一根柱。超出边界带就当没有，调用方继续用宏观高度。 */
  sample(dir: Vec3): { height: number; weight: number } | null {
    if (this.columns.length === 0 || dir.lengthSq() === 0) return null
    const n = dir.normalize()
    let best = Infinity
    let height = 0
    for (const column of this.columns) {
      const dot = n.x * column.x + n.y * column.y + n.z * column.z
      const radians = Math.acos(Math.min(1, Math.max(-1, dot)))
      if (radians < best) {
        best = radians
        height = column.height
      }
    }
    if (best >= EDGE) return null
    const weight = best <= FULL ? 1 : 1 - (best - FULL) / (EDGE - FULL)
    return { height, weight }
  }
}
