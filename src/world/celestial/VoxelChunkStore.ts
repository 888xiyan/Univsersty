/** 近地体素块。最小 MVP 不加载任何 chunk，占用保持为 0。 */
export class VoxelChunkStore {
  readonly chunks = new Map<string, unknown>()

  get size(): number {
    return this.chunks.size
  }
}
