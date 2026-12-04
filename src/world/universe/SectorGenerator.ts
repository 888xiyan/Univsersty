import { DEFAULT_GLOBAL_SEED, planetSeed, sectorSeed } from '../../core/hash/sectorSeed'
import { simplex3 } from '../../core/noise/simplex3'
import { Vec3 } from '../../core/math64'
import { SECTOR_SIZE, sectorKind } from './SectorGrid'

export interface SectorBodySpec {
  kind: 'sol' | 'debug'
  sx: number
  sy: number
  sz: number
  sectorSeed: number
  planetSeed: number
  radius: number
  name: string
}

const DEBUG_BASE_RADIUS = 4_000

/** Sector (0,0,0) 固定为太阳系。其余星区给一颗可降落的调试白膜球。 */
export function describeSector(sx: number, sy: number, sz: number, globalSeed = DEFAULT_GLOBAL_SEED): SectorBodySpec {
  const seed = sectorSeed(globalSeed, sx, sy, sz)
  const star = planetSeed(seed, 0)
  return {
    kind: sectorKind(sx, sy, sz) === 'sol' ? 'sol' : 'debug',
    sx,
    sy,
    sz,
    sectorSeed: seed,
    planetSeed: star,
    radius: debugRadius(star),
    name: sx === 0 && sy === 0 && sz === 0 ? '太阳系' : `调试星 ${sx},${sy},${sz}`,
  }
}

export function sectorOrigin(sx: number, sy: number, sz: number): Vec3 {
  return new Vec3((sx + 0.5) * SECTOR_SIZE, (sy + 0.5) * SECTOR_SIZE, (sz + 0.5) * SECTOR_SIZE)
}

function debugRadius(seed: number): number {
  const wobble = Math.max(-1, Math.min(1, simplex3(0.17, 0.41, 0.73, seed)))
  return DEBUG_BASE_RADIUS * (1 + 0.2 * wobble)
}
