import { Vec3 } from '../../core/math64'
import { directionOnSphere, FACE_IDS, faceOfDirection, type FaceId } from './CubeSphere'
import { shellGrid, voxelLodStage, type VoxelLodStage } from './VoxelLod'

const L2_WINDOW = 36
export const L3_WINDOW = 48

export interface SurfaceSample {
  height: number
  albedo: [number, number, number]
}

export interface VoxelShellInput {
  radius: number
  cameraLocal: Vec3
  sample: (dir: Vec3) => SurfaceSample
  /** 近处方块另按块流送。这里只留盖住地平线的粗层，中间不挖洞。 */
  coverOnly?: boolean
}

export interface VoxelShellPart {
  layer: number
  positions: Float32Array
  normals: Float32Array
  colors: Float32Array
  indices: Uint32Array
  quads: number
  cells: number
}

export interface VoxelShellMesh {
  stage: VoxelLodStage
  blockSize: number
  parts: VoxelShellPart[]
  chunks: number
}

interface Cell {
  i: number
  j: number
  h: number
  albedo: [number, number, number]
}

/**
 * 立方体面上的体素壳。远景是粗块，近景只在相机周围换更小的块。
 * 顶面半径来自 sample，和 getHeightAtDirection 用同一次量化。
 */
export function buildVoxelShell(input: VoxelShellInput): VoxelShellMesh {
  const distance = input.cameraLocal.length()
  const stage = voxelLodStage(distance, input.radius)
  const grid = shellGrid(input.radius)
  const cam = distance === 0 ? new Vec3(0, 0, 1) : input.cameraLocal.scale(1 / distance)
  const parts: VoxelShellPart[] = []
  if (stage === 'L0_DEEP') {
    parts.push(buildLayer(input, cam, grid.l0, null, 0, null))
  } else if (stage === 'L1_COARSE') {
    parts.push(buildLayer(input, cam, grid.l1, null, 0, null))
  } else if (stage === 'L2_STREAM') {
    const fine = windowAngle(grid.l2, L2_WINDOW)
    parts.push(buildLayer(input, cam, grid.l1, null, 0, { cam, keep: fine, cell: halfCell(grid.l1) }))
    parts.push(buildLayer(input, cam, grid.l2, L2_WINDOW, 1, null))
  } else if (input.coverOnly) {
    parts.push(buildLayer(input, cam, grid.l1, null, 0, null))
    parts.push(buildLayer(input, cam, grid.l2, L2_WINDOW, 1, null))
  } else {
    const mid = windowAngle(grid.l2, L2_WINDOW)
    const near = windowAngle(grid.l3, L3_WINDOW)
    parts.push(buildLayer(input, cam, grid.l1, null, 0, { cam, keep: mid, cell: halfCell(grid.l1) }))
    parts.push(buildLayer(input, cam, grid.l2, L2_WINDOW, 1, { cam, keep: near, cell: halfCell(grid.l2) }))
    parts.push(buildLayer(input, cam, grid.l3, L3_WINDOW, 2, null))
  }
  const chunks = parts.reduce((sum, part) => sum + part.cells, 0)
  const blockSize = stage === 'L3_SURFACE' ? grid.fineBlock : stage === 'L2_STREAM' ? (Math.PI / 2) * input.radius / grid.l2 : (Math.PI / 2) * input.radius / (stage === 'L0_DEEP' ? grid.l0 : grid.l1)
  return { stage, blockSize, parts: parts.filter((part) => part.quads > 0), chunks }
}

/** 近处的一块方块柱。边长沿 L3 格子计，不重做整颗壳。 */
export function buildColumnPatch(
  input: VoxelShellInput,
  patch: { face: FaceId; i0: number; j0: number; size: number },
): VoxelShellPart {
  const cells = shellGrid(input.radius).l3
  const built = buildFace(input, patch.face, cells, patch.i0, patch.i0 + patch.size, patch.j0, patch.j0 + patch.size, null)
  return {
    layer: 2,
    positions: new Float32Array(built.positions),
    normals: new Float32Array(built.normals),
    colors: new Float32Array(built.colors),
    indices: new Uint32Array(built.indices),
    quads: built.quads,
    cells: built.cells,
  }
}

/** 相机移动超过半个窗口才需要重做网格。 */
export function voxelShellKey(radius: number, signature: string, cameraLocal: Vec3): string {
  const distance = cameraLocal.length()
  const stage = voxelLodStage(distance, radius)
  if (stage === 'L0_DEEP' || stage === 'L1_COARSE' || distance === 0) return `${signature}|${stage}`
  const grid = shellGrid(radius)
  const dir = cameraLocal.scale(1 / distance)
  const { face, u, v } = faceOfDirection(dir)
  const cells = stage === 'L3_SURFACE' ? grid.l3 : grid.l2
  const step = stage === 'L3_SURFACE' ? 16 : 8
  const i = Math.floor((((u + 1) / 2) * cells) / step)
  const j = Math.floor((((v + 1) / 2) * cells) / step)
  return `${signature}|${stage}|${face}:${i}:${j}`
}

function windowAngle(cells: number, window: number): number {
  return (window / 2) * halfCell(cells) * 2
}

function halfCell(cells: number): number {
  return (Math.PI / 2) / cells / 2
}

interface OmitBand {
  cam: Vec3
  keep: number
  cell: number
}

function buildLayer(
  input: VoxelShellInput,
  cam: Vec3,
  cells: number,
  window: number | null,
  layer: number,
  omit: OmitBand | null,
): VoxelShellPart {
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  let quads = 0
  let drawn = 0
  const faces = window === null ? FACE_IDS : [faceOfDirection(cam).face]
  for (const face of faces) {
    const range = faceRange(face, cells, window, cam)
    const built = buildFace(input, face, cells, range.i0, range.i1, range.j0, range.j1, omit)
    const base = positions.length / 3
    append(positions, built.positions)
    append(normals, built.normals)
    append(colors, built.colors)
    for (const index of built.indices) indices.push(index + base)
    quads += built.quads
    drawn += built.cells
  }
  return {
    layer,
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
    quads,
    cells: drawn,
  }
}

function faceRange(face: FaceId, cells: number, window: number | null, cam: Vec3): { i0: number; i1: number; j0: number; j1: number } {
  if (window === null) return { i0: 0, i1: cells, j0: 0, j1: cells }
  const { face: camFace, u, v } = faceOfDirection(cam)
  if (camFace !== face) return { i0: 0, i1: 0, j0: 0, j1: 0 }
  const i = Math.floor(((u + 1) / 2) * cells)
  const j = Math.floor(((v + 1) / 2) * cells)
  const half = Math.floor(window / 2)
  return { i0: i - half, i1: i - half + window, j0: j - half, j1: j - half + window }
}

interface FaceMesh {
  positions: number[]
  normals: number[]
  colors: number[]
  indices: number[]
  quads: number
  cells: number
}

function buildFace(
  input: VoxelShellInput,
  face: FaceId,
  cells: number,
  i0: number,
  i1: number,
  j0: number,
  j1: number,
  omit: OmitBand | null,
): FaceMesh {
  const heights = new Map<string, number>()
  const albedo = new Map<string, [number, number, number]>()
  const draw: Cell[] = []
  const scratch = new Vec3()
  for (let j = j0 - 1; j < j1 + 1; j++) {
    for (let i = i0 - 1; i < i1 + 1; i++) {
      const u = -1 + ((i + 0.5) / cells) * 2
      const v = -1 + ((j + 0.5) / cells) * 2
      directionOnSphere(face, u, v, scratch)
      const key = `${i},${j}`
      const inside = i >= i0 && i < i1 && j >= j0 && j < j1 && !omitted(scratch, omit)
      if (!inside && (i < i0 || i >= i1 || j < j0 || j >= j1)) {
        heights.set(key, input.sample(scratch).height)
        continue
      }
      if (!inside) continue
      const sample = input.sample(scratch)
      heights.set(key, sample.height)
      albedo.set(key, sample.albedo)
      draw.push({ i, j, h: sample.height, albedo: sample.albedo })
    }
  }

  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  let quads = 0
  const mask = new Map<string, number>()
  const spilled: Cell[] = []
  for (const cell of draw) {
    if (cell.i < 0 || cell.j < 0 || cell.i >= cells || cell.j >= cells) spilled.push(cell)
    else mask.set(`${cell.i},${cell.j}`, Math.round(cell.h * 1000))
  }
  for (const rect of rectangles(mask)) {
    emitTop(face, cells, rect.u, rect.v, rect.u + rect.w, rect.v + rect.h, heights.get(`${rect.u},${rect.v}`) ?? 0, albedo.get(`${rect.u},${rect.v}`) ?? [0.6, 0.6, 0.6], positions, normals, colors, indices)
    quads += 1
  }
  for (const cell of spilled) {
    emitTop(face, cells, cell.i, cell.j, cell.i + 1, cell.j + 1, cell.h, cell.albedo, positions, normals, colors, indices)
    quads += 1
  }
  for (const cell of draw) {
    quads += emitWalls(face, cells, cell, heights, positions, normals, colors, indices)
  }
  return { positions, normals, colors, indices, quads, cells: draw.length }
}

function omitted(dir: Vec3, omit: OmitBand | null): boolean {
  if (!omit) return false
  const limit = omit.keep - omit.cell
  if (limit <= 0) return false
  const dot = dir.x * omit.cam.x + dir.y * omit.cam.y + dir.z * omit.cam.z
  const angle = Math.acos(Math.min(1, Math.max(-1, dot)))
  return angle + omit.cell < omit.keep
}

function emitTop(
  face: FaceId,
  cells: number,
  i0: number,
  j0: number,
  i1: number,
  j1: number,
  height: number,
  color: [number, number, number],
  positions: number[],
  normals: number[],
  colors: number[],
  indices: number[],
): void {
  const a = corner(face, cells, i0, j0, height)
  const b = corner(face, cells, i1, j0, height)
  const c = corner(face, cells, i1, j1, height)
  const d = corner(face, cells, i0, j1, height)
  const center = corner(face, cells, (i0 + i1) / 2, (j0 + j1) / 2, 1)
  emitQuad(a, b, c, d, center, color, positions, normals, colors, indices)
}

function emitWalls(
  face: FaceId,
  cells: number,
  cell: Cell,
  heights: Map<string, number>,
  positions: number[],
  normals: number[],
  colors: number[],
  indices: number[],
): number {
  let count = 0
  const sides: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]
  for (const [di, dj] of sides) {
    const other = heights.get(`${cell.i + di},${cell.j + dj}`)
    if (other === undefined || other >= cell.h - 1e-3) continue
    const edgeI = di > 0 ? cell.i + 1 : di < 0 ? cell.i : cell.i
    const edgeJ = dj > 0 ? cell.j + 1 : dj < 0 ? cell.j : cell.j
    const alongI = di === 0
    const a = corner(face, cells, edgeI, edgeJ, cell.h)
    const b = corner(face, cells, edgeI + (alongI ? 1 : 0), edgeJ + (alongI ? 0 : 1), cell.h)
    const c = corner(face, cells, edgeI + (alongI ? 1 : 0), edgeJ + (alongI ? 0 : 1), other)
    const d = corner(face, cells, edgeI, edgeJ, other)
    const drop = corner(face, cells, cell.i + 0.5 + di, cell.j + 0.5 + dj, 1)
    const here = corner(face, cells, cell.i + 0.5, cell.j + 0.5, 1)
    emitQuad(a, b, c, d, [drop[0] - here[0], drop[1] - here[1], drop[2] - here[2]], cell.albedo, positions, normals, colors, indices)
    count += 1
  }
  return count
}

function corner(face: FaceId, cells: number, i: number, j: number, height: number): [number, number, number] {
  const u = -1 + (i / cells) * 2
  const v = -1 + (j / cells) * 2
  const dir = directionOnSphere(face, u, v)
  return [dir.x * height, dir.y * height, dir.z * height]
}

function emitQuad(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
  outward: [number, number, number],
  color: [number, number, number],
  positions: number[],
  normals: number[],
  colors: number[],
  indices: number[],
): void {
  const ux = b[0] - a[0]
  const uy = b[1] - a[1]
  const uz = b[2] - a[2]
  const vx = d[0] - a[0]
  const vy = d[1] - a[1]
  const vz = d[2] - a[2]
  let nx = uy * vz - uz * vy
  let ny = uz * vx - ux * vz
  let nz = ux * vy - uy * vx
  const len = Math.hypot(nx, ny, nz) || 1
  nx /= len
  ny /= len
  nz /= len
  if (nx * outward[0] + ny * outward[1] + nz * outward[2] < 0) {
    nx = -nx
    ny = -ny
    nz = -nz
  }
  const base = positions.length / 3
  const outwardFace = nx * outward[0] + ny * outward[1] + nz * outward[2] >= 0
  const corners = outwardFace ? [a, b, c, d] : [a, d, c, b]
  for (const point of corners) {
    positions.push(point[0], point[1], point[2])
    normals.push(nx, ny, nz)
    colors.push(color[0], color[1], color[2])
  }
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
}

interface Rect {
  u: number
  v: number
  w: number
  h: number
}

function append(target: number[], source: number[]): void {
  for (let i = 0; i < source.length; i++) target.push(source[i]!)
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
    if (used.has(`${cell.u},${cell.v}`)) continue
    let w = 1
    while (w < 8 && mask.get(`${cell.u + w},${cell.v}`) === cell.id && !used.has(`${cell.u + w},${cell.v}`)) w += 1
    let h = 1
    for (;;) {
      if (h >= 8) break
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
    rects.push({ u: cell.u, v: cell.v, w, h })
  }
  return rects
}
