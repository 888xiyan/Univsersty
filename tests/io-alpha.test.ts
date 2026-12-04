import { describe, expect, it } from 'vitest'
import { Vec3 } from '../src/core/math64'
import { hash32, mulberry32 } from '../src/core/hash/mulberry32'
import { buildChunkMesh } from '../src/world/celestial/chunkMesh'
import { scaleClassFromRadius } from '../src/world/celestial/ScaleClass'
import { IO_DEFAULTS, createIoBody } from '../src/world/io/createIo'
import { ORE_CATALOG, generateOre } from '../src/world/io/ores'
import { cellIsDoor, outlineBlocks, outlineBounds, parseBlueprint } from '../src/voxel/Blueprint'
import { MOTHERSHIP_BLUEPRINT, SCOUT_BLUEPRINT } from '../src/voxel/blueprints/ioShips'

describe('木卫一种子', () => {
  it('同一 ioSeed 的高度和颜色可重复，火山频率会改变起伏', () => {
    const dir = new Vec3(0.2, -0.4, 0.9)
    const first = createIoBody()
    const second = createIoBody()
    expect(first.surface).toBe('IO')
    expect(first.scaleClass).toBe('PLANETARY')
    expect(first.getHeightAtDirection(dir)).toBe(second.getHeightAtDirection(dir))
    expect(first.macroFunction(dir).albedo).toEqual(second.macroFunction(dir).albedo)
    expect(first.macroFunction(dir).albedo[0]).toBeGreaterThan(first.macroFunction(dir).albedo[2])

    const low = createIoBody({ volcanoFrequency: 4 })
    const high = createIoBody({ volcanoFrequency: 24 })
    let delta = 0
    for (let i = 0; i < 10; i++) {
      const sampleDir = new Vec3(Math.sin(i), 0.2 * i - 0.8, Math.cos(i * 0.7))
      delta = Math.max(delta, Math.abs(low.getHeightAtDirection(sampleDir) - high.getHeightAtDirection(sampleDir)))
    }
    expect(delta).toBeGreaterThan(1)
  })

  it('外壳顶点使用和 getHeightAtDirection 相同的木卫一高度', () => {
    const body = createIoBody()
    const params = body.macroParams()
    const mesh = buildChunkMesh({
      type: 'BUILD_CHUNK',
      id: 1,
      face: 4,
      depth: 1,
      ix: 1,
      iy: 1,
      radius: params.radius,
      heightScale: params.heightScale,
      seed: params.seed,
      bodyKind: params.bodyKind,
      gridRes: 3,
      surface: params.surface,
      continentFrequency: params.continentFrequency,
      volcanoFrequency: params.volcanoFrequency,
      volcanoMix: params.volcanoMix,
    })
    const gridCount = 4 * 4
    for (let i = 0; i < gridCount; i++) {
      const x = mesh.positions[i * 3]! + mesh.center[0]
      const y = mesh.positions[i * 3 + 1]! + mesh.center[1]
      const z = mesh.positions[i * 3 + 2]! + mesh.center[2]
      const len = Math.hypot(x, y, z)
      const height = body.getHeightAtDirection(new Vec3(x / len, y / len, z / len))
      // 顶点相对块中心写成 Float32，再投回方向后允许厘米级偏差。
      expect(Math.abs(len - height)).toBeLessThan(0.02)
    }
  })
})

describe('教程矿石', () => {
  it('generateOre 由种子和层决定，种类落在 3 到 5 种目录里', () => {
    expect(ORE_CATALOG.length).toBeGreaterThanOrEqual(3)
    expect(ORE_CATALOG.length).toBeLessThanOrEqual(5)
    const layer0 = generateOre(IO_DEFAULTS.seed, 0)
    expect(layer0).toEqual(generateOre(IO_DEFAULTS.seed, 0))
    expect(layer0).not.toEqual(generateOre(IO_DEFAULTS.seed, 1))
    expect(layer0).toHaveLength(4)
    for (const deposit of layer0) {
      expect(ORE_CATALOG.some((kind) => kind.id === deposit.id && kind.name === deposit.name)).toBe(true)
      expect(deposit.color).toHaveLength(3)
      expect(Math.hypot(...deposit.direction)).toBeCloseTo(1, 5)
      expect(deposit.direction[2]).toBeGreaterThan(0.9)
    }
    expect(layer0[0]?.direction[0]).toBeLessThan(0)
    expect(mulberry32(hash32(1, 2, 3))()).toBe(mulberry32(hash32(1, 2, 3))())
    expect(hash32(1, 0, 0)).not.toBe(hash32(1, 1, 0))
  })
})

describe('白膜蓝图', () => {
  it('解析母舰和侦查艇，外壳留出门洞，尺度是 REGULAR', () => {
    const mothership = parseBlueprint(MOTHERSHIP_BLUEPRINT)
    const scout = parseBlueprint(SCOUT_BLUEPRINT)
    expect(mothership.scaleClass).toBe('REGULAR')
    expect(scout.blueprintId).toBe('ship_io_scout_v1')
    expect(scout.rootBox.children?.[1]?.isSubContainer).toBe(true)

    const blocks = outlineBlocks(mothership.rootBox)
    const door = mothership.rootBox.door
    expect(door).toBeDefined()
    expect(cellIsDoor(4, 4, 12, 10, 5, 18, door!)).toBe(true)
    expect(blocks.some((block) => block.x === 4 && block.y === 4 && block.z === 12)).toBe(false)
    expect(blocks.some((block) => block.x === 0 && block.y === 4 && block.z === 0)).toBe(true)
    expect(blocks.some((block) => block.x === 5 && block.y === 2 && block.z === 9)).toBe(false)

    const bounds = outlineBounds(blocks)
    const half = Math.max(
      (bounds.max[0] - bounds.min[0]) / 2,
      (bounds.max[1] - bounds.min[1]) / 2,
      (bounds.max[2] - bounds.min[2]) / 2,
    )
    expect(scaleClassFromRadius(half)).toBe('REGULAR')
    expect(() => parseBlueprint(null)).toThrow(/蓝图/)
    expect(() => parseBlueprint({ ...SCOUT_BLUEPRINT, scaleClass: 'HUGE' })).toThrow(/scaleClass/)
  })
})
