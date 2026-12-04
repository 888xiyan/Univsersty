export type BoxFace = '+x' | '-x' | '+y' | '-y' | '+z' | '-z'

export interface DoorSpec {
  face: BoxFace
  /** 门洞在该面上的归一化矩形，0–1。u 沿第一切向，v 沿第二切向。 */
  u0: number
  v0: number
  u1: number
  v1: number
}

export interface BoxNode {
  role: string
  size: [number, number, number]
  offset?: [number, number, number]
  children?: BoxNode[]
  isSubContainer?: boolean
  door?: DoorSpec
}

export interface Blueprint {
  blueprintId: string
  scaleClass: 'REGULAR' | 'PLANETARY'
  seed: number
  generatorVersion: string
  rootBox: BoxNode
}

export interface OutlineBlock {
  x: number
  y: number
  z: number
  role: string
}

const FACES: readonly BoxFace[] = ['+x', '-x', '+y', '-y', '+z', '-z']

/** 把盒子树收成外壳方块。内部掏空，门洞矩形上的外壳格子去掉。 */
export function outlineBlocks(root: BoxNode): OutlineBlock[] {
  const cells = new Map<string, OutlineBlock>()
  emit(root, 0, 0, 0, cells)
  return [...cells.values()]
}

export function outlineBounds(blocks: readonly OutlineBlock[]): {
  min: [number, number, number]
  max: [number, number, number]
} {
  if (blocks.length === 0) throw new Error('蓝图外壳是空的')
  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity
  for (const block of blocks) {
    minX = Math.min(minX, block.x)
    minY = Math.min(minY, block.y)
    minZ = Math.min(minZ, block.z)
    maxX = Math.max(maxX, block.x + 1)
    maxY = Math.max(maxY, block.y + 1)
    maxZ = Math.max(maxZ, block.z + 1)
  }
  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
  }
}

export function parseBlueprint(input: unknown): Blueprint {
  const record = asRecord(input, '蓝图')
  const scaleClass = record.scaleClass
  if (scaleClass !== 'REGULAR' && scaleClass !== 'PLANETARY') {
    throw new Error('蓝图 scaleClass 必须是 REGULAR 或 PLANETARY')
  }
  return {
    blueprintId: asString(record.blueprintId, 'blueprintId'),
    scaleClass,
    seed: asFinite(record.seed, 'seed'),
    generatorVersion: asString(record.generatorVersion, 'generatorVersion'),
    rootBox: parseBox(record.rootBox),
  }
}

export function cellIsDoor(
  ix: number,
  iy: number,
  iz: number,
  nx: number,
  ny: number,
  nz: number,
  door: DoorSpec,
): boolean {
  const onFace =
    (door.face === '+x' && ix === nx - 1) ||
    (door.face === '-x' && ix === 0) ||
    (door.face === '+y' && iy === ny - 1) ||
    (door.face === '-y' && iy === 0) ||
    (door.face === '+z' && iz === nz - 1) ||
    (door.face === '-z' && iz === 0)
  if (!onFace) return false
  const u = doorU(door.face, ix, iy, iz, nx, ny, nz)
  const v = doorV(door.face, ix, iy, iz, nx, ny, nz)
  return u >= door.u0 && u <= door.u1 && v >= door.v0 && v <= door.v1
}

function emit(node: BoxNode, ox: number, oy: number, oz: number, cells: Map<string, OutlineBlock>): void {
  const [sx, sy, sz] = node.size
  const off = node.offset ?? [0, 0, 0]
  const x0 = ox + Math.round(off[0])
  const y0 = oy + Math.round(off[1])
  const z0 = oz + Math.round(off[2])
  const nx = Math.max(1, Math.round(sx))
  const ny = Math.max(1, Math.round(sy))
  const nz = Math.max(1, Math.round(sz))
  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const shell = ix === 0 || iy === 0 || iz === 0 || ix === nx - 1 || iy === ny - 1 || iz === nz - 1
        if (!shell) continue
        if (node.door && cellIsDoor(ix, iy, iz, nx, ny, nz, node.door)) continue
        const x = x0 + ix
        const y = y0 + iy
        const z = z0 + iz
        cells.set(`${x},${y},${z}`, { x, y, z, role: node.role })
      }
    }
  }
  for (const child of node.children ?? []) emit(child, x0, y0, z0, cells)
}

function doorU(face: BoxFace, ix: number, iy: number, iz: number, nx: number, ny: number, nz: number): number {
  if (face === '+x' || face === '-x') return (iy + 0.5) / ny
  return (ix + 0.5) / nx
}

function doorV(face: BoxFace, ix: number, iy: number, iz: number, nx: number, ny: number, nz: number): number {
  if (face === '+z' || face === '-z') return (iy + 0.5) / ny
  if (face === '+x' || face === '-x') return (iz + 0.5) / nz
  return (iz + 0.5) / nz
}

function parseBox(input: unknown): BoxNode {
  const record = asRecord(input, '盒子')
  const size = asTuple(record.size, 'size')
  if (size.some((value) => value <= 0)) throw new Error('盒子 size 必须是正数')
  const node: BoxNode = {
    role: asString(record.role, 'role'),
    size,
  }
  if (record.offset !== undefined) node.offset = asTuple(record.offset, 'offset')
  if (record.isSubContainer !== undefined) {
    if (typeof record.isSubContainer !== 'boolean') throw new Error('isSubContainer 必须是布尔值')
    node.isSubContainer = record.isSubContainer
  }
  if (record.door !== undefined) node.door = parseDoor(record.door)
  if (record.children !== undefined) {
    if (!Array.isArray(record.children)) throw new Error('children 必须是数组')
    node.children = record.children.map((child) => parseBox(child))
  }
  return node
}

function parseDoor(input: unknown): DoorSpec {
  const record = asRecord(input, '门')
  const face = record.face
  if (typeof face !== 'string' || !FACES.includes(face as BoxFace)) throw new Error('门 face 无效')
  return {
    face: face as BoxFace,
    u0: asFinite(record.u0, 'u0'),
    v0: asFinite(record.v0, 'v0'),
    u1: asFinite(record.u1, 'u1'),
    v1: asFinite(record.v1, 'v1'),
  }
}

function asRecord(input: unknown, label: string): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new Error(`${label}必须是对象`)
  return input as Record<string, unknown>
}

function asString(input: unknown, label: string): string {
  if (typeof input !== 'string' || input.length === 0) throw new Error(`${label} 必须是非空字符串`)
  return input
}

function asFinite(input: unknown, label: string): number {
  if (typeof input !== 'number' || !Number.isFinite(input)) throw new Error(`${label} 必须是有限数字`)
  return input
}

function asTuple(input: unknown, label: string): [number, number, number] {
  if (!Array.isArray(input) || input.length !== 3) throw new Error(`${label} 必须是长度为 3 的数组`)
  return [asFinite(input[0], label), asFinite(input[1], label), asFinite(input[2], label)]
}
