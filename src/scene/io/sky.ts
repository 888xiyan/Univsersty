import { CanvasTexture, Mesh, MeshStandardMaterial, SphereGeometry, SRGBColorSpace } from 'three'
import { Vec3 } from '../../core/math64'

/** 潮汐锁定：木星挂在着陆点北侧的天空里，不跟着太阳转。 */
export const JUPITER_DIR = new Vec3(0, 0.46, 0.89).normalizeMut()

export function createJupiterDisc(): Mesh {
  const bands = jupiterBands()
  const mesh = new Mesh(
    new SphereGeometry(4200, 32, 24),
    new MeshStandardMaterial({
      map: bands,
      emissive: 0xffc48a,
      emissiveMap: bands,
      emissiveIntensity: 0.55,
      roughness: 1,
      metalness: 0,
    }),
  )
  mesh.frustumCulled = false
  mesh.userData.kind = 'sky'
  return mesh
}

function jupiterBands(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const pen = canvas.getContext('2d')
  if (!pen) return new CanvasTexture(canvas)
  const bands = ['#c4895a', '#efe0c2', '#a8643c', '#f3d7a4', '#8d4a32', '#e7c49a', '#b56a42']
  const height = canvas.height / bands.length
  bands.forEach((color, index) => {
    pen.fillStyle = color
    pen.fillRect(0, index * height, canvas.width, height + 1)
  })
  pen.fillStyle = '#c4503a'
  pen.beginPath()
  pen.ellipse(168, 78, 18, 10, 0.2, 0, Math.PI * 2)
  pen.fill()
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}
