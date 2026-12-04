import { Quat } from './Quat'
import { Vec3 } from './Vec3'

/** 列主序 4×4 矩阵，内存布局与 Three.js Matrix4 一致。 */
export class Mat4 {
  readonly m: Float64Array

  constructor(m?: Float64Array) {
    this.m = m ?? new Float64Array(16)
    if (!m) this.identity()
  }

  static identity(): Mat4 {
    return new Mat4()
  }

  identity(): this {
    const t = this.m
    t[0] = 1
    t[1] = 0
    t[2] = 0
    t[3] = 0
    t[4] = 0
    t[5] = 1
    t[6] = 0
    t[7] = 0
    t[8] = 0
    t[9] = 0
    t[10] = 1
    t[11] = 0
    t[12] = 0
    t[13] = 0
    t[14] = 0
    t[15] = 1
    return this
  }

  clone(): Mat4 {
    return new Mat4(new Float64Array(this.m))
  }

  copy(other: Mat4): this {
    this.m.set(other.m)
    return this
  }

  /** 刚体变换：平移后旋转，无缩放。公式与 Three.js `Matrix4.compose` 对齐。 */
  compose(position: Vec3, rotation: Quat): this {
    const te = this.m
    const x = rotation.x
    const y = rotation.y
    const z = rotation.z
    const w = rotation.w
    const x2 = x + x
    const y2 = y + y
    const z2 = z + z
    const xx = x * x2
    const xy = x * y2
    const xz = x * z2
    const yy = y * y2
    const yz = y * z2
    const zz = z * z2
    const wx = w * x2
    const wy = w * y2
    const wz = w * z2

    te[0] = 1 - (yy + zz)
    te[1] = xy + wz
    te[2] = xz - wy
    te[3] = 0

    te[4] = xy - wz
    te[5] = 1 - (xx + zz)
    te[6] = yz + wx
    te[7] = 0

    te[8] = xz + wy
    te[9] = yz - wx
    te[10] = 1 - (xx + yy)
    te[11] = 0

    te[12] = position.x
    te[13] = position.y
    te[14] = position.z
    te[15] = 1
    return this
  }

  /** `this = a * b`。`this` 不得与 a、b 别名。 */
  multiply(a: Mat4, b: Mat4): this {
    const ae = a.m
    const be = b.m
    const te = this.m
    for (let c = 0; c < 4; c++) {
      const b0 = be[c * 4]!
      const b1 = be[c * 4 + 1]!
      const b2 = be[c * 4 + 2]!
      const b3 = be[c * 4 + 3]!
      for (let r = 0; r < 4; r++) {
        te[c * 4 + r] =
          ae[r]! * b0 + ae[4 + r]! * b1 + ae[8 + r]! * b2 + ae[12 + r]! * b3
      }
    }
    return this
  }

  /** 旋转+平移的逆。要求 3×3 为纯旋转。 */
  invertRigid(): this {
    const r0 = this.m[0]!
    const r1 = this.m[1]!
    const r2 = this.m[2]!
    const r4 = this.m[4]!
    const r5 = this.m[5]!
    const r6 = this.m[6]!
    const r8 = this.m[8]!
    const r9 = this.m[9]!
    const r10 = this.m[10]!
    const tx = this.m[12]!
    const ty = this.m[13]!
    const tz = this.m[14]!

    this.m[0] = r0
    this.m[1] = r4
    this.m[2] = r8
    this.m[4] = r1
    this.m[5] = r5
    this.m[6] = r9
    this.m[8] = r2
    this.m[9] = r6
    this.m[10] = r10

    const nx = this.m[0]!
    const ny = this.m[4]!
    const nz = this.m[8]!
    this.m[12] = -(nx * tx + ny * ty + nz * tz)
    this.m[13] = -(this.m[1]! * tx + this.m[5]! * ty + this.m[9]! * tz)
    this.m[14] = -(this.m[2]! * tx + this.m[6]! * ty + this.m[10]! * tz)
    return this
  }

  transformPoint(v: Vec3, out = new Vec3()): Vec3 {
    const t = this.m
    out.x = t[0]! * v.x + t[4]! * v.y + t[8]! * v.z + t[12]!
    out.y = t[1]! * v.x + t[5]! * v.y + t[9]! * v.z + t[13]!
    out.z = t[2]! * v.x + t[6]! * v.y + t[10]! * v.z + t[14]!
    return out
  }

  toFloat32Array(): Float32Array {
    const out = new Float32Array(16)
    for (let i = 0; i < 16; i++) out[i] = this.m[i]!
    return out
  }
}

/** PRD 中的 Matrix4D 名称。 */
export { Mat4 as Matrix4D }
