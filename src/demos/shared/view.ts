import {
  AmbientLight,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three'
import { Quat, Vec3 } from '../../core/math64'
import { FloatingOrigin } from '../../render/FloatingOrigin'
import { Starfield } from '../../render/Starfield'

const SUN_WORLD = new Vec3(0.62, 0.42, 0.28).normalizeMut()

export interface DemoView {
  renderer: WebGLRenderer
  scene: Scene
  camera: PerspectiveCamera
  sun: DirectionalLight
  stars: Starfield
  floating: FloatingOrigin
  resize: () => void
  updateSun: (cameraRot: Quat) => void
  dispose: () => void
}

export interface ViewOptions {
  /** 视觉探针 drawImage 需要；仅 Io 等开启遥测时打开。 */
  preserveDrawingBuffer?: boolean
}

export function createView(canvas: HTMLCanvasElement, options: ViewOptions = {}): DemoView {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: options.preserveDrawingBuffer === true,
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x05060a)
  renderer.outputColorSpace = SRGBColorSpace

  const scene = new Scene()
  const camera = new PerspectiveCamera(70, 1, 0.08, 500_000)
  scene.add(camera)

  const ambient = new AmbientLight(0xb9c7e6, 0.38)
  const sun = new DirectionalLight(0xfff1dc, 1.45)
  scene.add(ambient, sun, sun.target)

  const stars = new Starfield()
  scene.add(stars.points)
  const floating = new FloatingOrigin()
  const sunView = new Vec3()
  const inverse = new Quat()

  const resize = () => {
    const width = Math.max(1, canvas.clientWidth)
    const height = Math.max(1, canvas.clientHeight)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  resize()
  const observer = new ResizeObserver(() => resize())
  observer.observe(canvas)
  window.addEventListener('resize', resize)

  return {
    renderer,
    scene,
    camera,
    sun,
    stars,
    floating,
    resize,
    updateSun(cameraRot: Quat) {
      inverse.copy(cameraRot).invertMut().rotateInto(SUN_WORLD, sunView)
      sun.position.set(sunView.x * 20, sunView.y * 20, sunView.z * 20)
      sun.target.position.set(0, 0, 0)
      sun.target.updateMatrixWorld()
    },
    dispose() {
      observer.disconnect()
      window.removeEventListener('resize', resize)
      stars.points.geometry.dispose()
      const material = stars.points.material
      if (!Array.isArray(material)) material.dispose()
      renderer.dispose()
    },
  }
}
