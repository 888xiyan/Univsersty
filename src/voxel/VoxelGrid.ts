export interface VoxelCell {
  x: number
  y: number
  z: number
  id: number
}

/** 稀疏体素。id 为 0 表示空，不占存储。 */
export class VoxelGrid {
  private readonly cells = new Map<string, number>()

  get size(): number {
    return this.cells.size
  }

  static key(x: number, y: number, z: number): string {
    return `${x | 0},${y | 0},${z | 0}`
  }

  get(x: number, y: number, z: number): number {
    return this.cells.get(VoxelGrid.key(x, y, z)) ?? 0
  }

  has(x: number, y: number, z: number): boolean {
    return this.cells.has(VoxelGrid.key(x, y, z))
  }

  set(x: number, y: number, z: number, id: number): void {
    const key = VoxelGrid.key(x, y, z)
    if (id === 0) this.cells.delete(key)
    else this.cells.set(key, id)
  }

  entries(): VoxelCell[] {
    const out: VoxelCell[] = []
    for (const [key, id] of this.cells) {
      const [x, y, z] = key.split(',').map(Number)
      out.push({ x: x!, y: y!, z: z!, id })
    }
    return out
  }

  clear(): void {
    this.cells.clear()
  }
}
