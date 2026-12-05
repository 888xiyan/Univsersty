import { describe, expect, it } from 'vitest'
import { Vec3 } from '../src/core/math64'
import { CelestialBody } from '../src/world/celestial/CelestialBody'
import { faceDirection, FACE_IDS, type FaceId } from '../src/world/celestial/CubeSphere'
import { buildChunkMesh } from '../src/world/celestial/chunkMesh'
import {
  collectLeaves,
  createPlanetRoots,
  maxLeafDepth,
  skirtNeeded,
  updateQuadtree,
} from '../src/world/celestial/QuadtreeLOD'
import { representationStage } from '../src/world/celestial/RepresentationLOD'
import { l3BlockSize, outerVoxelRadius, voxelLodStage } from '../src/world/celestial/VoxelLod'
import { scaleClassFromRadius } from '../src/world/celestial/ScaleClass'

describe('CelestialBody', () => {
  it('1 公里是 REGULAR 和 PLANETARY 的分界', () => {
    expect(scaleClassFromRadius(999)).toBe('REGULAR')
    expect(scaleClassFromRadius(1000)).toBe('PLANETARY')
    const small = new CelestialBody({ radius: 200, bodyKind: 'ARTIFICIAL' })
    const planet = new CelestialBody({ radius: 8_000, seed: 7 })
    expect(small.scaleClass).toBe('REGULAR')
    expect(planet.scaleClass).toBe('PLANETARY')
    expect(planet.voxelChunks.size).toBe(0)
    expect(planet.bodyKind).toBe('NATURAL')
  })

  it('getHeightAtDirection 与 macroFunction 同源且可重复', () => {
    const body = new CelestialBody({ radius: 8_000, heightScale: 400, seed: 42, bodyKind: 'NATURAL' })
    const dir = new Vec3(0.2, 0.5, 0.8).normalize()
    const sample = body.macroFunction(dir)
    const block = l3BlockSize(body.radius)
    const outer = outerVoxelRadius(sample.height, block)
    expect(body.getHeightAtDirection(dir)).toBe(outer)
    expect(body.getHeightAtDirection(dir)).toBe(body.surfaceSample(dir).height)
    expect(outer).toBeGreaterThanOrEqual(sample.height - 1e-6)
    expect(outer - sample.height).toBeLessThanOrEqual(block + 1e-6)
    expect(body.fillRule(dir, sample.height)).toBe(true)
    expect(body.fillRule(dir, sample.height + block)).toBe(false)
    expect(sample.height).toBeGreaterThan(body.radius - body.heightScale - 1)
    expect(sample.height).toBeLessThan(body.radius + body.heightScale + 1)

    const other = new CelestialBody({ radius: 8_000, heightScale: 400, seed: 99 })
    expect(other.getHeightAtDirection(dir)).not.toBe(sample.height)
    expect(body.getTerrainHeight(90, 0)).toBe(body.getHeightAtDirection(new Vec3(0, 1, 0)))
  })

  it('近地体素柱在柱心抬高表面，边界外仍用宏观高度', () => {
    const body = new CelestialBody({ radius: 8_000, seed: 7 })
    const dir = new Vec3(0, 1, 0)
    const macro = body.macroFunction(dir).height
    const raised = macro + 2_000
    body.voxelChunks.setColumn(dir, raised)
    expect(body.getHeightAtDirection(dir)).toBeCloseTo(raised, 4)
    const away = new Vec3(1, 0, 0)
    const awayMacro = body.macroFunction(away).height
    expect(body.getHeightAtDirection(away)).toBeCloseTo(outerVoxelRadius(awayMacro, l3BlockSize(body.radius)), 4)
    const edge = new Vec3(0.04, 1, 0)
    const blended = body.getHeightAtDirection(edge)
    expect(blended).toBeGreaterThan(body.macroFunction(edge).height)
    expect(blended).toBeLessThan(raised)
  })

  it('表征阶段按 20R / 3R / 1.5R 切换', () => {
    const radius = 1000
    expect(representationStage(20 * radius + 1, radius)).toBe('S1_DEEP')
    expect(representationStage(20 * radius, radius)).toBe('S2_CONTINUOUS')
    expect(representationStage(3 * radius, radius)).toBe('S3_MORPH')
    expect(representationStage(1.5 * radius, radius)).toBe('S4_VOXEL')
    expect(representationStage(100, radius)).toBe('S4_VOXEL')
    expect(voxelLodStage(20 * radius + 1, radius)).toBe('L0_DEEP')
    expect(voxelLodStage(20 * radius, radius)).toBe('L1_COARSE')
    expect(voxelLodStage(3 * radius, radius)).toBe('L2_STREAM')
    expect(voxelLodStage(1.5 * radius, radius)).toBe('L3_SURFACE')
  })
})

describe('cube sphere', () => {
  it('六个面的边在球面上两两重合', () => {
    const counts = new Map<string, number>()
    for (const face of FACE_IDS) {
      for (const edge of [0, 1, 2, 3] as const) {
        for (let step = 0; step <= 4; step++) {
          const t = -1 + (step / 4) * 2
          const u = edge === 0 ? -1 : edge === 1 ? 1 : t
          const v = edge === 2 ? -1 : edge === 3 ? 1 : t
          const dir = faceDirection(face, u, v)
          expect(dir.length()).toBeCloseTo(1, 6)
          const key = `${dir.x.toFixed(5)},${dir.y.toFixed(5)},${dir.z.toFixed(5)}`
          counts.set(key, (counts.get(key) ?? 0) + 1)
        }
      }
    }
    for (const count of counts.values()) expect(count).toBeGreaterThanOrEqual(2)
  })
})

describe('quadtree', () => {
  it('远离时保持六个根节点，贴近时分裂，飞远后再合并', () => {
    const radius = 1000
    const roots = createPlanetRoots()
    const height = () => radius
    updateQuadtree(roots, new Vec3(0, 0, radius * 80), radius, height, {
      kSplit: 4.8,
      kMerge: 6.6,
      maxDepth: 6,
      maxSplitsPerUpdate: 400,
    })
    expect(maxLeafDepth(roots)).toBe(0)
    expect(collectLeaves(roots)).toHaveLength(6)

    updateQuadtree(roots, new Vec3(0, 0, radius + 40), radius, height, {
      kSplit: 4.8,
      kMerge: 6.6,
      maxDepth: 6,
      maxSplitsPerUpdate: 400,
    })
    const leaves = collectLeaves(roots)
    expect(maxLeafDepth(roots)).toBeGreaterThanOrEqual(3)
    expect(leaves.length).toBeGreaterThan(6)
    expect(leaves.length).toBeLessThan(2500)

    updateQuadtree(roots, new Vec3(0, 0, radius * 80), radius, height, {
      kSplit: 4.8,
      kMerge: 6.6,
      maxDepth: 6,
      maxSplitsPerUpdate: 400,
    })
    expect(maxLeafDepth(roots)).toBe(0)
    expect(collectLeaves(roots)).toHaveLength(6)
  })

  it('侧面滞回不会在一帧里把深子树拆平，差一层的邻块不拉裙边', () => {
    const radius = 1000
    const roots = createPlanetRoots()
    const height = () => radius
    const settings = { kSplit: 4.8, kMerge: 6.6, maxDepth: 6, maxSplitsPerUpdate: 400 }
    const near = new Vec3(0, 0, radius + 40)
    for (let step = 0; step < 4; step++) updateQuadtree(roots, near, radius, height, settings)
    const before = maxLeafDepth(roots)
    expect(before).toBeGreaterThanOrEqual(3)
    const side = new Vec3(Math.sin(1.15) * (radius + 40), 0, Math.cos(1.15) * (radius + 40))
    updateQuadtree(roots, side, radius, height, settings)
    expect(maxLeafDepth(roots)).toBeGreaterThan(2)

    const root = roots[0]!
    expect(skirtNeeded(root, roots)).toBe(false)
    root.children = root.split()
    const child = root.children[0]!
    child.children = child.split()
    const across = child.children[1]!
    across.children = across.split()
    const deep = across.children[1]!
    expect(deep.depth - 1).toBeGreaterThan(1)
    expect(skirtNeeded(deep, roots)).toBe(true)
    expect(skirtNeeded(child.children[3]!, roots)).toBe(false)
  })
})

describe('chunk mesh', () => {
  it('网格有限、法线朝外、裙边比地表更靠近地心，并且可重复', () => {
    const request = {
      type: 'BUILD_CHUNK' as const,
      id: 1,
      face: 4 as FaceId,
      depth: 1,
      ix: 1,
      iy: 1,
      radius: 8000,
      heightScale: 400,
      seed: 5,
      bodyKind: 'NATURAL' as const,
      gridRes: 4,
    }
    const mesh = buildChunkMesh(request)
    const again = buildChunkMesh(request)
    expect(mesh.positions.length).toBe(again.positions.length)
    expect(mesh.positions[0]).toBe(again.positions[0])
    expect(mesh.indices.length % 3).toBe(0)

    const vertexCount = mesh.positions.length / 3
    for (const index of mesh.indices) expect(index).toBeLessThan(vertexCount)

    let minRadius = Infinity
    let maxRadius = 0
    for (let i = 0; i < vertexCount; i++) {
      const x = mesh.positions[i * 3]! + mesh.center[0]
      const y = mesh.positions[i * 3 + 1]! + mesh.center[1]
      const z = mesh.positions[i * 3 + 2]! + mesh.center[2]
      const radius = Math.hypot(x, y, z)
      expect(Number.isFinite(radius)).toBe(true)
      minRadius = Math.min(minRadius, radius)
      maxRadius = Math.max(maxRadius, radius)
      const nx = mesh.normals[i * 3]!
      const ny = mesh.normals[i * 3 + 1]!
      const nz = mesh.normals[i * 3 + 2]!
      expect(nx * x + ny * y + nz * z).toBeGreaterThan(0)
    }
    expect(maxRadius).toBeGreaterThan(request.radius - request.heightScale)
    expect(minRadius).toBeLessThan(request.radius - 10)
  })
})
