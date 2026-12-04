export interface BuildBlock {
  id: number
  name: string
  color: [number, number, number]
}

/** 白膜建造色。纯色区分类型，不贴图。 */
export const BUILD_PALETTE: readonly BuildBlock[] = [
  { id: 1, name: '灰壳', color: [0.78, 0.8, 0.84] },
  { id: 2, name: '硫板', color: [0.9, 0.72, 0.2] },
  { id: 3, name: '霜板', color: [0.58, 0.84, 0.74] },
]

export function buildBlock(id: number): BuildBlock {
  return BUILD_PALETTE.find((block) => block.id === id) ?? BUILD_PALETTE[0]!
}

export function paletteRecord(): Record<number, [number, number, number]> {
  const record: Record<number, [number, number, number]> = {}
  for (const block of BUILD_PALETTE) record[block.id] = block.color
  return record
}
