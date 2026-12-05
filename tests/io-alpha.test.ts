import { describe, expect, it } from 'vitest'
import { Vec3 } from '../src/core/math64'
import { hash32, mulberry32 } from '../src/core/hash/mulberry32'
import { buildChunkMesh } from '../src/world/celestial/chunkMesh'
import { directionOnSphere } from '../src/world/celestial/CubeSphere'
import { shellGrid } from '../src/world/celestial/VoxelLod'
import { buildVoxelShell, type VoxelShellMesh } from '../src/world/celestial/VoxelShell'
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

  it('体素壳顶面使用和 getHeightAtDirection 相同的木卫一高度', () => {
    const body = createIoBody()
    const grid = shellGrid(body.radius)
    const i = Math.floor(grid.l3 / 2)
    const j = Math.floor(grid.l3 / 2)
    const dir = directionOnSphere(4, -1 + ((i + 0.5) / grid.l3) * 2, -1 + ((j + 0.5) / grid.l3) * 2)
    const shell = buildVoxelShell({
      radius: body.radius,
      cameraLocal: dir.scale(body.radius + 80),
      sample: (sampleDir) => body.surfaceSample(sampleDir),
    })
    expect(shell.stage).toBe('L3_SURFACE')
    const height = body.getHeightAtDirection(dir)
    expect(rayHitsShell(shell, dir, height)).toBe(true)
    const far = buildVoxelShell({
      radius: body.radius,
      cameraLocal: dir.scale(body.radius * 8),
      sample: (dir) => body.surfaceSample(dir),
    })
    expect(far.stage).toBe('L1_COARSE')
    expect(far.blockSize).toBeGreaterThan(shell.blockSize * 4)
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

function rayHitsShell(shell: VoxelShellMesh, dir: Vec3, height: number): boolean {
  const aim = dir.normalize()
  for (const part of shell.parts) {
    const index = part.indices
    const position = part.positions
    for (let t = 0; t < index.length; t += 3) {
      const a = vertex(position, index[t]!)
      const b = vertex(position, index[t + 1]!)
      const c = vertex(position, index[t + 2]!)
      if (Math.abs(len3(a) - height) > 0.08) continue
      if (Math.abs(len3(b) - height) > 0.08) continue
      if (Math.abs(len3(c) - height) > 0.08) continue
      if (rayHits(aim, a, b, c)) return true
    }
  }
  return false
}

function vertex(position: Float32Array, index: number): [number, number, number] {
  return [position[index * 3]!, position[index * 3 + 1]!, position[index * 3 + 2]!]
}

function len3(point: [number, number, number]): number {
  return Math.hypot(point[0], point[1], point[2])
}

function rayHits(dir: Vec3, a: [number, number, number], b: [number, number, number], c: [number, number, number]): boolean {
  const e1: [number, number, number] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const e2: [number, number, number] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const p = cross(dir, e2)
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]
  if (Math.abs(det) < 1e-8) return false
  const inv = 1 / det
  const s: [number, number, number] = [-a[0], -a[1], -a[2]]
  const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) * inv
  if (u < -1e-4 || u > 1 + 1e-4) return false
  const q = cross(s, e1)
  const v = (dir.x * q[0] + dir.y * q[1] + dir.z * q[2]) * inv
  if (v < -1e-4 || u + v > 1 + 1e-4) return false
  const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv
  return t > 0
}

function cross(a: Vec3 | [number, number, number], b: [number, number, number]): [number, number, number] {
  const ax = Array.isArray(a) ? a[0] : a.x
  const ay = Array.isArray(a) ? a[1] : a.y
  const az = Array.isArray(a) ? a[2] : a.z
  return [ay * b[2] - az * b[1], az * b[0] - ax * b[2], ax * b[1] - ay * b[0]]
}
