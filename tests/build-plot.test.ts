import { describe, expect, it } from 'vitest'
import { Vec3 } from '../src/core/math64'
import { BuildPlot, loadPlot, savePlot, solidCell, targetCell, type KeyValueStore } from '../src/voxel/BuildPlot'
import { greedyMesh } from '../src/voxel/GreedyMesher'
import { paletteRecord } from '../src/voxel/blockPalette'

const PALETTE = paletteRecord()

describe('greedy meshing', () => {
  it('单块是 6 个朝外的四边形', () => {
    const mesh = greedyMesh([{ x: 0, y: 0, z: 0, id: 1 }], PALETTE)
    expect(mesh.quads).toBe(6)
    expect(mesh.indices.length).toBe(36)
    const center: [number, number, number] = [0.5, 0.5, 0.5]
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const a = vertex(mesh.positions, mesh.indices[i]!)
      const b = vertex(mesh.positions, mesh.indices[i + 1]!)
      const c = vertex(mesh.positions, mesh.indices[i + 2]!)
      const normal = cross(sub(b, a), sub(c, a))
      const outward = dot(normal, sub(a, center))
      expect(outward).toBeGreaterThan(0)
    }
  })

  it('相邻同材质合并，异材质保留接触面', () => {
    const same = greedyMesh(
      [
        { x: 0, y: 0, z: 0, id: 1 },
        { x: 1, y: 0, z: 0, id: 1 },
      ],
      PALETTE,
    )
    const different = greedyMesh(
      [
        { x: 0, y: 0, z: 0, id: 1 },
        { x: 1, y: 0, z: 0, id: 2 },
      ],
      PALETTE,
    )
    const cube = greedyMesh(
      [
        { x: 0, y: 0, z: 0, id: 1 },
        { x: 1, y: 0, z: 0, id: 1 },
        { x: 0, y: 1, z: 0, id: 1 },
        { x: 1, y: 1, z: 0, id: 1 },
        { x: 0, y: 0, z: 1, id: 1 },
        { x: 1, y: 0, z: 1, id: 1 },
        { x: 0, y: 1, z: 1, id: 1 },
        { x: 1, y: 1, z: 1, id: 1 },
      ],
      PALETTE,
    )
    expect(same.quads).toBe(6)
    expect(different.quads).toBe(12)
    expect(cube.quads).toBe(6)
  })

  it('一千块的合并留在主线程可完成的时间内', () => {
    const blocks = []
    for (let i = 0; i < 1000; i++) {
      blocks.push({
        x: i % 10,
        y: Math.floor(i / 10) % 10,
        z: Math.floor(i / 100),
        id: (i % 2) + 1,
      })
    }
    const started = performance.now()
    const mesh = greedyMesh(blocks, PALETTE)
    expect(performance.now() - started).toBeLessThan(250)
    expect(mesh.quads).toBeGreaterThan(6)
    expect(mesh.indices.length).toBe(mesh.quads * 6)
  })
})

describe('build plot', () => {
  it('16 格沿切向铺开，相对法线的高度差接近 0', () => {
    const up = new Vec3(1, 2, 3).normalize()
    const plot = BuildPlot.fromSurface(new Vec3(1e8, 0, 0), up, new Vec3(0, 0, -1))
    const start = plot.localToWorld(new Vec3(0.5, 0.5, 0.5))
    const end = plot.localToWorld(new Vec3(15.5, 0.5, 0.5))
    expect(start.distance(end)).toBeCloseTo(15, 5)
    expect(Math.abs(end.sub(start).dot(up))).toBeLessThan(1e-6)
  })

  it('视线和法线平行时，基地的竖直轴仍然贴着地表法线', () => {
    const up = new Vec3(0, 0, 1)
    const plot = BuildPlot.fromSurface(new Vec3(0, 0, 0), up, new Vec3(0, 0, -1))
    const upright = plot.localToWorld(new Vec3(0, 1, 0)).sub(plot.position).normalize()
    expect(upright.dot(up)).toBeGreaterThan(0.999)
    const along = plot.localToWorld(new Vec3(15, 0, 0)).sub(plot.position)
    expect(Math.abs(along.dot(up))).toBeLessThan(1e-6)
  })

  it('放置 10 块、拆除 3 块，重载后仍是剩下的 7 块', () => {
    const store = memoryStore()
    const plot = BuildPlot.fromSurface(new Vec3(4, 5, 6), new Vec3(0, 1, 0), new Vec3(0, 0, -1))
    for (let x = 0; x < 10; x++) expect(plot.place(x, 0, 0, 1)).toBe(true)
    expect(plot.remove(0, 0, 0)).toBe(true)
    expect(plot.remove(1, 0, 0)).toBe(true)
    expect(plot.remove(2, 0, 0)).toBe(true)
    savePlot(store, 18216001, plot)
    const loaded = loadPlot(store, 18216001)
    expect(loaded?.grid.size).toBe(7)
    expect(loaded?.grid.has(9, 0, 0)).toBe(true)
    expect(loaded?.grid.has(2, 0, 0)).toBe(false)
    const again = plot.localToWorld(new Vec3(9.5, 0.5, 0.5))
    const restored = loaded!.localToWorld(new Vec3(9.5, 0.5, 0.5))
    expect(again.distance(restored)).toBeLessThan(1e-9)
  })

  it('对着顶面连续放置会往上堆，拆的是表面那一格', () => {
    const plot = BuildPlot.fromSurface(new Vec3(0, 0, 0), new Vec3(0, 1, 0), new Vec3(0, 0, -1))
    plot.place(0, 0, 0, 1)
    const point = plot.localToWorld(new Vec3(0.5, 1, 0.5))
    const normal = new Vec3(0, 1, 0)
    expect(targetCell(plot, point, normal)).toEqual([0, 1, 0])
    plot.place(0, 1, 0, 1)
    plot.place(0, 2, 0, 1)
    expect(targetCell(plot, point, normal)).toEqual([0, 3, 0])
    expect(solidCell(plot, point, normal)).toEqual([0, 0, 0])
  })

  it('空基地会清掉存档，坏 JSON 读成空', () => {
    const store = memoryStore()
    const plot = BuildPlot.fromSurface(new Vec3(0, 0, 0), new Vec3(0, 1, 0), new Vec3(1, 0, 0))
    plot.place(0, 0, 0, 1)
    savePlot(store, 3, plot)
    plot.remove(0, 0, 0)
    savePlot(store, 3, plot)
    expect(loadPlot(store, 3)).toBeNull()
    store.setItem('univsersty:alpha2:plot:3', '{')
    expect(loadPlot(store, 3)).toBeNull()
  })
})

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

function vertex(positions: Float32Array, index: number): [number, number, number] {
  return [positions[index * 3]!, positions[index * 3 + 1]!, positions[index * 3 + 2]!]
}

function sub(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function cross(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function dot(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
