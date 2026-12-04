import { simplex3 } from './simplex3'

/** 分形布朗运动，结果约在 [-1, 1]。 */
export function fbm3(
  x: number,
  y: number,
  z: number,
  seed = 0,
  octaves = 5,
  lacunarity = 2,
  gain = 0.5,
): number {
  let sum = 0
  let amplitude = 1
  let frequency = 1
  let weight = 0
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * simplex3(x * frequency, y * frequency, z * frequency, seed + i * 101)
    weight += amplitude
    amplitude *= gain
    frequency *= lacunarity
  }
  return weight === 0 ? 0 : sum / weight
}
