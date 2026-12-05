export interface BuildBlock {
  id: number
  name: string
  color: [number, number, number]
  roughness: number
  metalness: number
}

/** 木卫一建造面。四种近距可分开的材质，仍不贴图。 */
export const BUILD_PALETTE: readonly BuildBlock[] = [
  { id: 1, name: '合金', color: [0.62, 0.67, 0.74], roughness: 0.38, metalness: 0.62 },
  { id: 2, name: '硫板', color: [0.86, 0.62, 0.16], roughness: 0.86, metalness: 0.02 },
  { id: 3, name: '玄武', color: [0.26, 0.24, 0.23], roughness: 0.94, metalness: 0.02 },
  { id: 4, name: '矿渣', color: [0.42, 0.62, 0.34], roughness: 0.72, metalness: 0.18 },
]

export function buildBlock(id: number): BuildBlock {
  return BUILD_PALETTE.find((block) => block.id === id) ?? BUILD_PALETTE[0]!
}

export function paletteRecord(): Record<number, [number, number, number]> {
  const record: Record<number, [number, number, number]> = {}
  for (const block of BUILD_PALETTE) record[block.id] = block.color
  return record
}
