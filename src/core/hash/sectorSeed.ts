import { hash32 } from './mulberry32'

/** 试验机默认宇宙种子。体验服再换成赛季下发的 globalSeed。 */
export const DEFAULT_GLOBAL_SEED = 0x5e4501

/** `Hash(globalSeed, sx, sy, sz)`。同一坐标反复访问结果不变。 */
export function sectorSeed(globalSeed: number, sx: number, sy: number, sz: number): number {
  return hash32(globalSeed, sx, sy, sz)
}

export function planetSeed(seed: number, index = 0): number {
  return hash32(seed, index, 0x91a7)
}
