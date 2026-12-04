import type { VoxelCell } from './VoxelGrid'

export interface GreedyMeshData {
  positions: Float32Array
  normals: Float32Array
  colors: Float32Array
  indices: Uint32Array
  quads: number
}

const AXES = [
  { d: 0, u: 1, v: 2 },
  { d: 1, u: 2, v: 0 },
  { d: 2, u: 0, v: 1 },
] as const

/**
 * 把同材质共面方块合并成矩形。内部相贴的同材质面会被消掉。
 * 坐标单位是方块，(x,y,z) 占据 [x,x+1] × [y,y+1] × [z,z+1]。
 */
export function greedyMesh(
  blocks: readonly VoxelCell[],
  palette: Record<number, [number, number, number]>,
  blockSize = 1,
): GreedyMeshData {
  const grid = new Map<string, number>()
  for (const block of blocks) {
    if (block.id === 0) continue
    grid.set(`${block.x},${block.y},${block.z}`, block.id)
  }

  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  let quads = 0

  for (const axis of AXES) {
    for (const sign of [1, -1] as const) {
      const masks = new Map<number, Map<string, number>>()
      for (const [key, id] of grid) {
        const coord = key.split(',').map(Number)
        const x = coord[0]!
        const y = coord[1]!
        const z = coord[2]!
        const tuple = [x, y, z]
        const neighbor = tuple.slice()
        neighbor[axis.d] = tuple[axis.d]! + sign
        const other = grid.get(`${neighbor[0]},${neighbor[1]},${neighbor[2]}`) ?? 0
        if (other === id) continue
        const slice = tuple[axis.d]!
        let mask = masks.get(slice)
        if (!mask) {
          mask = new Map()
          masks.set(slice, mask)
        }
        mask.set(`${tuple[axis.u]},${tuple[axis.v]}`, id)
      }
      for (const [slice, mask] of masks) {
        for (const rect of rectangles(mask)) {
          emitQuad(axis.d, axis.u, axis.v, sign, slice, rect, palette, blockSize, positions, normals, colors, indices)
          quads += 1
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
    quads,
  }
}

interface Rect {
  u: number
  v: number
  w: number
  h: number
  id: number
}

function rectangles(mask: Map<string, number>): Rect[] {
  const cells = [...mask.entries()]
    .map(([key, id]) => {
      const [u, v] = key.split(',').map(Number)
      return { u: u!, v: v!, id }
    })
    .sort((a, b) => a.v - b.v || a.u - b.u)
  const used = new Set<string>()
  const rects: Rect[] = []
  for (const cell of cells) {
    const start = `${cell.u},${cell.v}`
    if (used.has(start)) continue
    let w = 1
    while (mask.get(`${cell.u + w},${cell.v}`) === cell.id && !used.has(`${cell.u + w},${cell.v}`)) w += 1
    let h = 1
    for (;;) {
      let row = true
      for (let i = 0; i < w; i++) {
        const key = `${cell.u + i},${cell.v + h}`
        if (mask.get(key) !== cell.id || used.has(key)) {
          row = false
          break
        }
      }
      if (!row) break
      h += 1
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) used.add(`${cell.u + x},${cell.v + y}`)
    }
    rects.push({ u: cell.u, v: cell.v, w, h, id: cell.id })
  }
  return rects
}

function emitQuad(
  d: number,
  uAxis: number,
  vAxis: number,
  sign: 1 | -1,
  slice: number,
  rect: Rect,
  palette: Record<number, [number, number, number]>,
  blockSize: number,
  positions: number[],
  normals: number[],
  colors: number[],
  indices: number[],
): void {
  const plane = (sign > 0 ? slice + 1 : slice) * blockSize
  const u0 = rect.u * blockSize
  const v0 = rect.v * blockSize
  const u1 = (rect.u + rect.w) * blockSize
  const v1 = (rect.v + rect.h) * blockSize
  const corners = [
    [u0, v0],
    [u1, v0],
    [u1, v1],
    [u0, v1],
  ]
  const base = positions.length / 3
  const normal = [0, 0, 0]
  normal[d] = sign
  const color = palette[rect.id] ?? [0.8, 0.8, 0.8]
  for (const [u, v] of corners) {
    const point = [0, 0, 0]
    point[d] = plane
    point[uAxis] = u!
    point[vAxis] = v!
    positions.push(point[0]!, point[1]!, point[2]!)
    normals.push(normal[0]!, normal[1]!, normal[2]!)
    colors.push(color[0], color[1], color[2])
  }
  if (sign > 0) indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  else indices.push(base, base + 2, base + 1, base, base + 3, base + 2)
}
