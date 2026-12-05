import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import { outlineBounds, type OutlineBlock } from '../voxel/Blueprint'

const ROLE_COLOR: Record<string, [number, number, number]> = {
  HULL_CORE: [0.82, 0.84, 0.88],
  COCKPIT: [0.55, 0.72, 0.86],
  CARGO_BAY: [0.72, 0.64, 0.5],
  ENGINE: [0.45, 0.47, 0.52],
}

const FACES: Array<{ n: [number, number, number]; verts: [number, number, number][] }> = [
  { n: [1, 0, 0], verts: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], verts: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { n: [0, 1, 0], verts: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], verts: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], verts: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], verts: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
]

/** 把外壳格子收成一个双面网格。原点在包围盒中心。shaded 时走金属粗糙度，供木卫一舰体。 */
export function createWhiteboxMesh(blocks: readonly OutlineBlock[], blockSize = 1, shaded = false): Mesh {
  const bounds = outlineBounds(blocks)
  const center = [
    ((bounds.min[0] + bounds.max[0]) / 2) * blockSize,
    ((bounds.min[1] + bounds.max[1]) / 2) * blockSize,
    ((bounds.min[2] + bounds.max[2]) / 2) * blockSize,
  ] as const
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const indices: number[] = []

  for (const block of blocks) {
    const color = ROLE_COLOR[block.role] ?? [0.75, 0.75, 0.78]
    const originX = block.x * blockSize - center[0]
    const originY = block.y * blockSize - center[1]
    const originZ = block.z * blockSize - center[2]
    for (const face of FACES) {
      const base = positions.length / 3
      for (const corner of face.verts) {
        positions.push(originX + corner[0] * blockSize, originY + corner[1] * blockSize, originZ + corner[2] * blockSize)
        normals.push(face.n[0], face.n[1], face.n[2])
        colors.push(color[0], color[1], color[2])
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  const material = shaded
    ? new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.5, side: DoubleSide })
    : new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })
  const mesh = new Mesh(geometry, material)
  mesh.castShadow = shaded
  mesh.receiveShadow = shaded
  return mesh
}
