import { Vec3 } from '../../core/math64'
import type { ChunkBuildRequest } from './chunkProtocol'
import { faceDirection, type FaceId } from './CubeSphere'
import { sampleMacro, type MacroParams } from './MacroSurface'

export interface ChunkMeshData {
  positions: Float32Array
  normals: Float32Array
  colors: Float32Array
  indices: Uint32Array
  center: [number, number, number]
}

const dir = new Vec3()
const dirU = new Vec3()
const dirV = new Vec3()
const p = new Vec3()
const pu = new Vec3()
const pv = new Vec3()
const edge1 = new Vec3()
const edge2 = new Vec3()
const normal = new Vec3()

/** 生成一块立方球面网格，顶点相对块中心，便于浮动原点之后仍是小数值。 */
export function buildChunkMesh(req: ChunkBuildRequest): ChunkMeshData {
  const segments = Math.max(1, req.gridRes)
  const vertRes = segments + 1
  const gridCount = vertRes * vertRes
  const useSkirt = req.skirt !== false
  const skirtCount = useSkirt ? (segments + 1) * 4 : 0
  const vertexCount = gridCount + skirtCount
  const positions = new Float32Array(vertexCount * 3)
  const normals = new Float32Array(vertexCount * 3)
  const colors = new Float32Array(vertexCount * 3)
  const indices = new Uint32Array(segments * segments * 6 + (useSkirt ? segments * 4 * 6 : 0))

  const size = 2 / (1 << req.depth)
  const uMin = -1 + req.ix * size
  const vMin = -1 + req.iy * size
  const params: MacroParams = {
    radius: req.radius,
    heightScale: req.heightScale,
    seed: req.seed,
    bodyKind: req.bodyKind,
    surface: req.surface ?? 'GENERIC',
    continentFrequency: req.continentFrequency,
    volcanoFrequency: req.volcanoFrequency,
    volcanoMix: req.volcanoMix,
  }

  faceDirection(req.face, uMin + size * 0.5, vMin + size * 0.5, dir)
  const centerHeight = sampleMacro(dir, params).height
  const center: [number, number, number] = [dir.x * centerHeight, dir.y * centerHeight, dir.z * centerHeight]
  const skirtDepth = Math.max(req.radius * size * 0.12, req.heightScale * 0.2)

  for (let y = 0; y < vertRes; y++) {
    for (let x = 0; x < vertRes; x++) {
      const u = uMin + (x / segments) * size
      const v = vMin + (y / segments) * size
      writeVertex(req.face, u, v, params, center, (y * vertRes + x) * 3, positions, normals, colors)
    }
  }

  let indexCursor = 0
  let flip = false
  {
    const ax = positions[0]!
    const ay = positions[1]!
    const az = positions[2]!
    const bx = positions[3]! - ax
    const by = positions[4]! - ay
    const bz = positions[5]! - az
    const dx = positions[vertRes * 3]! - ax
    const dy = positions[vertRes * 3 + 1]! - ay
    const dz = positions[vertRes * 3 + 2]! - az
    const nx = by * dz - bz * dy
    const ny = bz * dx - bx * dz
    const nz = bx * dy - by * dx
    const rx = ax + center[0]
    const ry = ay + center[1]
    const rz = az + center[2]
    if (nx * rx + ny * ry + nz * rz < 0) flip = true
  }

  const pushTri = (a: number, b: number, c: number) => {
    indices[indexCursor++] = a
    indices[indexCursor++] = flip ? c : b
    indices[indexCursor++] = flip ? b : c
  }

  for (let y = 0; y < segments; y++) {
    for (let x = 0; x < segments; x++) {
      const a = y * vertRes + x
      const b = a + 1
      const d = a + vertRes
      const c = d + 1
      pushTri(a, b, d)
      pushTri(b, c, d)
    }
  }

  if (useSkirt) {
    let skirtVertex = gridCount
    const emitEdge = (at: (step: number) => number) => {
      const base = skirtVertex
      for (let step = 0; step <= segments; step++) {
        pullSkirt(at(step), skirtVertex++, positions, normals, colors, center, skirtDepth)
      }
      for (let step = 0; step < segments; step++) {
        const a = at(step)
        const b = at(step + 1)
        const sa = base + step
        const sb = base + step + 1
        pushTri(a, b, sb)
        pushTri(a, sb, sa)
      }
    }

    emitEdge((step) => step)
    emitEdge((step) => segments * vertRes + step)
    emitEdge((step) => step * vertRes)
    emitEdge((step) => step * vertRes + segments)
  }

  return {
    positions,
    normals,
    colors,
    indices: indices.slice(0, indexCursor),
    center,
  }
}

function writeVertex(
  face: FaceId,
  u: number,
  v: number,
  params: MacroParams,
  center: [number, number, number],
  offset: number,
  positions: Float32Array,
  normals: Float32Array,
  colors: Float32Array,
): void {
  faceDirection(face, u, v, dir)
  const sample = sampleMacro(dir, params)
  p.copy(dir).scaleMut(sample.height)

  const eps = 0.01
  const upX = Math.abs(dir.y) > 0.85 ? 1 : 0
  const upY = upX === 1 ? 0 : 1
  tangentFrom(dir, upX, upY, 0, edge1)
  dir.crossInto(edge1, edge2).normalizeMut()
  dirU.set(dir.x + edge1.x * eps, dir.y + edge1.y * eps, dir.z + edge1.z * eps).normalizeMut()
  dirV.set(dir.x + edge2.x * eps, dir.y + edge2.y * eps, dir.z + edge2.z * eps).normalizeMut()

  const hu = sampleMacro(dirU, params).height
  const hv = sampleMacro(dirV, params).height
  pu.copy(dirU).scaleMut(hu)
  pv.copy(dirV).scaleMut(hv)
  edge1.copy(pu).subMut(p)
  edge2.copy(pv).subMut(p)
  edge1.crossInto(edge2, normal)
  if (normal.dot(dir) < 0) normal.scaleMut(-1)
  normal.normalizeMut()

  positions[offset] = p.x - center[0]
  positions[offset + 1] = p.y - center[1]
  positions[offset + 2] = p.z - center[2]
  normals[offset] = normal.x
  normals[offset + 1] = normal.y
  normals[offset + 2] = normal.z
  colors[offset] = sample.albedo[0]
  colors[offset + 1] = sample.albedo[1]
  colors[offset + 2] = sample.albedo[2]
}

function tangentFrom(radial: Vec3, upX: number, upY: number, upZ: number, out: Vec3): void {
  out.set(
    radial.y * upZ - radial.z * upY,
    radial.z * upX - radial.x * upZ,
    radial.x * upY - radial.y * upX,
  )
  if (out.lengthSq() < 1e-8) out.set(1, 0, 0)
  else out.normalizeMut()
}

function pullSkirt(
  source: number,
  dest: number,
  positions: Float32Array,
  normals: Float32Array,
  colors: Float32Array,
  center: [number, number, number],
  skirtDepth: number,
): void {
  const s3 = source * 3
  const d3 = dest * 3
  const wx = positions[s3]! + center[0]
  const wy = positions[s3 + 1]! + center[1]
  const wz = positions[s3 + 2]! + center[2]
  const len = Math.hypot(wx, wy, wz) || 1
  const next = Math.max(1, len - skirtDepth)
  const scale = next / len
  positions[d3] = wx * scale - center[0]
  positions[d3 + 1] = wy * scale - center[1]
  positions[d3 + 2] = wz * scale - center[2]
  normals[d3] = normals[s3]!
  normals[d3 + 1] = normals[s3 + 1]!
  normals[d3 + 2] = normals[s3 + 2]!
  colors[d3] = colors[s3]!
  colors[d3 + 1] = colors[s3 + 1]!
  colors[d3 + 2] = colors[s3 + 2]!
}
