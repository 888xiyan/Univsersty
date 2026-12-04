import { simplex3 } from '../../core/noise/simplex3'

export interface NoiseSample {
  t: number
  m: number
  d: number
}

/**
 * 星域宏观场。坐标用星区单位，频率低于 1，所以相邻 Sector 是渐变而不是跳色。
 * T 温度，M 重金属，D 星云密度。
 */
export function sampleNoiseFields(sx: number, sy: number, sz: number, seed = 0): NoiseSample {
  return {
    t: simplex3(sx * 0.2, sy * 0.2, sz * 0.2, seed),
    m: simplex3(sx * 0.15 + 100, sy * 0.15 + 20, sz * 0.15 + 40, seed + 1),
    d: simplex3(sx * 0.1 + 200, sy * 0.1 + 80, sz * 0.1 + 160, seed + 2),
  }
}
