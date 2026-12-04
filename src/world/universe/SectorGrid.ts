/** 约 10,000 km。Sector (0,0,0) 锁成手工太阳系，不走随机星区。 */
export const SECTOR_SIZE = 10_000_000

export type SectorKind = 'sol' | 'procedural'

export function sectorIndex(x: number, y: number, z: number): [number, number, number] {
  return [Math.floor(x / SECTOR_SIZE), Math.floor(y / SECTOR_SIZE), Math.floor(z / SECTOR_SIZE)]
}

export function sectorKind(sx: number, sy: number, sz: number): SectorKind {
  if (sx === 0 && sy === 0 && sz === 0) return 'sol'
  return 'procedural'
}
