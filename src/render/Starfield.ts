import { BufferAttribute, BufferGeometry, Points, PointsMaterial } from 'three'
import { Quat, Vec3 } from '../core/math64'

/** 星星放在相机空间里，避免用大坐标。 */
export class Starfield {
  readonly points: Points
  private readonly directions: Float32Array
  private readonly positions: Float32Array
  private readonly scratch = new Vec3()
  private readonly inverse = new Quat()

  constructor(count = 700) {
    this.directions = new Float32Array(count * 3)
    this.positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const z = Math.random() * 2 - 1
      const theta = Math.random() * Math.PI * 2
      const ring = Math.sqrt(Math.max(0, 1 - z * z))
      this.directions[i * 3] = ring * Math.cos(theta)
      this.directions[i * 3 + 1] = z
      this.directions[i * 3 + 2] = ring * Math.sin(theta)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3))
    this.points = new Points(
      geometry,
      new PointsMaterial({ color: 0xd5def2, size: 1.5, sizeAttenuation: false }),
    )
    this.points.frustumCulled = false
    this.points.matrixAutoUpdate = false
  }

  update(cameraRot: Quat): void {
    this.inverse.copy(cameraRot).invertMut()
    const distance = 8_000
    for (let i = 0; i < this.directions.length; i += 3) {
      this.scratch.set(this.directions[i]!, this.directions[i + 1]!, this.directions[i + 2]!)
      this.inverse.rotateInto(this.scratch, this.scratch)
      this.positions[i] = this.scratch.x * distance
      this.positions[i + 1] = this.scratch.y * distance
      this.positions[i + 2] = this.scratch.z * distance
    }
    const attribute = this.points.geometry.getAttribute('position') as BufferAttribute
    attribute.needsUpdate = true
  }
}
