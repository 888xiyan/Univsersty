import { BackSide, FrontSide, Mesh, MeshBasicMaterial, SphereGeometry } from 'three'

/**
 * 纯色大气壳，不是 Rayleigh / Mie。
 * 在壳外看正面，进入壳内后改看背面，当作一层天色。
 */
export function createAtmosphereShell(shellRadius: number): Mesh {
  const geometry = new SphereGeometry(shellRadius, 64, 48)
  const material = new MeshBasicMaterial({
    color: 0x79b6ff,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: FrontSide,
  })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  return mesh
}

export function setAtmosphereSide(mesh: Mesh, inside: boolean): void {
  const material = mesh.material
  if (!(material instanceof MeshBasicMaterial)) return
  const side = inside ? BackSide : FrontSide
  if (material.side === side) return
  material.side = side
  material.needsUpdate = true
}
