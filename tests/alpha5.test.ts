import { describe, expect, it } from 'vitest'
import { hash32 } from '../src/core/hash/mulberry32'
import { DEFAULT_GLOBAL_SEED, planetSeed, sectorSeed } from '../src/core/hash/sectorSeed'
import { sampleNoiseFields } from '../src/world/universe/NoiseFields'
import { describeSector, sectorOrigin } from '../src/world/universe/SectorGenerator'
import { sectorIndex } from '../src/world/universe/SectorGrid'

describe('sectorSeed', () => {
  it('同一坐标哈希不变，换一格或换种子就变', () => {
    expect(sectorSeed(DEFAULT_GLOBAL_SEED, 2, 0, -1)).toBe(sectorSeed(DEFAULT_GLOBAL_SEED, 2, 0, -1))
    expect(sectorSeed(DEFAULT_GLOBAL_SEED, 2, 0, -1)).not.toBe(sectorSeed(DEFAULT_GLOBAL_SEED, 2, 0, 0))
    expect(sectorSeed(DEFAULT_GLOBAL_SEED, 2, 0, 0)).not.toBe(sectorSeed(DEFAULT_GLOBAL_SEED + 1, 2, 0, 0))
    expect(sectorSeed(7, 1, 2, 0)).not.toBe(hash32(7, 1, 2))
    expect(hash32(1, 2, 3)).toBe(hash32(1, 2, 3))
  })

  it('调试星半径落在基准的 ±20%，太阳系不走随机星', () => {
    const star = describeSector(4, -1, 2)
    expect(star.kind).toBe('debug')
    expect(star.radius).toBeGreaterThanOrEqual(3_200)
    expect(star.radius).toBeLessThanOrEqual(4_800)
    expect(describeSector(4, -1, 2).planetSeed).toBe(planetSeed(star.sectorSeed, 0))
    expect(describeSector(4, -1, 2).radius).toBe(star.radius)
    expect(describeSector(0, 0, 0).kind).toBe('sol')
    expect(describeSector(0, 0, 0).name).toBe('太阳系')
    const origin = sectorOrigin(4, -1, 2)
    expect(sectorIndex(origin.x, origin.y, origin.z)).toEqual([4, -1, 2])
  })
})

describe('NoiseFields', () => {
  it('相邻 Sector 的 T/M/D 是渐变，场本身不是一条直线', () => {
    const line = []
    for (let x = -8; x <= 8; x++) line.push(sampleNoiseFields(x, 0, 1, DEFAULT_GLOBAL_SEED))
    for (const channel of ['t', 'm', 'd'] as const) {
      let maxStep = 0
      let min = Infinity
      let max = -Infinity
      for (let i = 0; i < line.length; i++) {
        const value = line[i]![channel]
        min = Math.min(min, value)
        max = Math.max(max, value)
        if (i === 0) continue
        maxStep = Math.max(maxStep, Math.abs(value - line[i - 1]![channel]))
      }
      expect(maxStep).toBeLessThan(0.9)
      expect(max - min).toBeGreaterThan(0.15)
      const left = sampleNoiseFields(0, 0, 1, DEFAULT_GLOBAL_SEED)[channel]
      const right = sampleNoiseFields(1, 0, 1, DEFAULT_GLOBAL_SEED)[channel]
      const mid = sampleNoiseFields(0.5, 0, 1, DEFAULT_GLOBAL_SEED)[channel]
      expect(Math.abs(mid - (left + right) / 2)).toBeLessThan(0.12)
    }
  })

  it('固定坐标的噪声快照不变', () => {
    const sample = sampleNoiseFields(1, -2, 3, DEFAULT_GLOBAL_SEED)
    expect([sample.t, sample.m, sample.d].map((value) => value.toFixed(6))).toEqual([
      '0.347940',
      '0.256537',
      '0.099881',
    ])
  })
})
