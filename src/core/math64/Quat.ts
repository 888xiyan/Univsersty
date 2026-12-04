import { Vec3 } from './Vec3'

/**
 * 单位四元数。乘法顺序与 Three.js 一致：`this.multiply(q)` 表示 `this = this * q`。
 * 向量旋转为 `q * v * q⁻¹`。
 */
export class Quat {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
    public w = 1,
  ) {}

  static identity(): Quat {
    return new Quat()
  }

  /** 列主序旋转矩阵转四元数，分支与 Three.js `setFromRotationMatrix` 一致。 */
  static fromRotationMatrix(matrix: { m: ArrayLike<number> } | ArrayLike<number>): Quat {
    const te = 'm' in matrix ? matrix.m : matrix
    const m11 = te[0]!
    const m12 = te[4]!
    const m13 = te[8]!
    const m21 = te[1]!
    const m22 = te[5]!
    const m23 = te[9]!
    const m31 = te[2]!
    const m32 = te[6]!
    const m33 = te[10]!
    const trace = m11 + m22 + m33
    const q = new Quat()
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1)
      q.w = 0.25 / s
      q.x = (m32 - m23) * s
      q.y = (m13 - m31) * s
      q.z = (m21 - m12) * s
    } else if (m11 > m22 && m11 > m33) {
      const s = 2 * Math.sqrt(1 + m11 - m22 - m33)
      q.w = (m32 - m23) / s
      q.x = 0.25 * s
      q.y = (m12 + m21) / s
      q.z = (m13 + m31) / s
    } else if (m22 > m33) {
      const s = 2 * Math.sqrt(1 + m22 - m11 - m33)
      q.w = (m13 - m31) / s
      q.x = (m12 + m21) / s
      q.y = 0.25 * s
      q.z = (m23 + m32) / s
    } else {
      const s = 2 * Math.sqrt(1 + m33 - m11 - m22)
      q.w = (m21 - m12) / s
      q.x = (m13 + m31) / s
      q.y = (m23 + m32) / s
      q.z = 0.25 * s
    }
    return q.normalizeMut()
  }

  /** 三根正交轴作为矩阵的列：X 右、Y 上、Z 后。 */
  static fromBasis(xAxis: Vec3, yAxis: Vec3, zAxis: Vec3): Quat {
    const t = new Float64Array(16)
    t[0] = xAxis.x
    t[1] = xAxis.y
    t[2] = xAxis.z
    t[4] = yAxis.x
    t[5] = yAxis.y
    t[6] = yAxis.z
    t[8] = zAxis.x
    t[9] = zAxis.y
    t[10] = zAxis.z
    t[15] = 1
    return Quat.fromRotationMatrix(t)
  }

  static fromAxisAngle(axis: Vec3, angle: number): Quat {
    const half = angle * 0.5
    const s = Math.sin(half)
    const n = axis.length()
    if (n === 0) return new Quat()
    const inv = s / n
    return new Quat(axis.x * inv, axis.y * inv, axis.z * inv, Math.cos(half))
  }

  clone(): Quat {
    return new Quat(this.x, this.y, this.z, this.w)
  }

  copy(q: Quat): this {
    this.x = q.x
    this.y = q.y
    this.z = q.z
    this.w = q.w
    return this
  }

  set(x: number, y: number, z: number, w: number): this {
    this.x = x
    this.y = y
    this.z = z
    this.w = w
    return this
  }

  dot(q: Quat): number {
    return this.x * q.x + this.y * q.y + this.z * q.z + this.w * q.w
  }

  length(): number {
    return Math.hypot(this.x, this.y, this.z, this.w)
  }

  normalizeMut(): this {
    const len = this.length()
    if (len === 0) return this.set(0, 0, 0, 1)
    const inv = 1 / len
    this.x *= inv
    this.y *= inv
    this.z *= inv
    this.w *= inv
    return this
  }

  /** 单位四元数的逆等于共轭。 */
  invertMut(): this {
    this.x = -this.x
    this.y = -this.y
    this.z = -this.z
    return this
  }

  invert(): Quat {
    return this.clone().invertMut()
  }

  /** `this = a * b`（先应用 b，再应用 a）。 */
  multiplyQuats(a: Quat, b: Quat): this {
    const ax = a.x
    const ay = a.y
    const az = a.z
    const aw = a.w
    const bx = b.x
    const by = b.y
    const bz = b.z
    const bw = b.w
    this.x = ax * bw + aw * bx + ay * bz - az * by
    this.y = ay * bw + aw * by + az * bx - ax * bz
    this.z = az * bw + aw * bz + ax * by - ay * bx
    this.w = aw * bw - ax * bx - ay * by - az * bz
    return this
  }

  multiply(q: Quat): this {
    return this.multiplyQuats(this, q)
  }

  multiplyNew(q: Quat): Quat {
    return new Quat().multiplyQuats(this, q)
  }

  rotate(v: Vec3): Vec3 {
    return this.rotateInto(v, new Vec3())
  }

  rotateInto(v: Vec3, out: Vec3): Vec3 {
    const vx = v.x
    const vy = v.y
    const vz = v.z
    const qx = this.x
    const qy = this.y
    const qz = this.z
    const qw = this.w
    const tx = 2 * (qy * vz - qz * vy)
    const ty = 2 * (qz * vx - qx * vz)
    const tz = 2 * (qx * vy - qy * vx)
    out.x = vx + qw * tx + (qy * tz - qz * ty)
    out.y = vy + qw * ty + (qz * tx - qx * tz)
    out.z = vz + qw * tz + (qx * ty - qy * tx)
    return out
  }

  slerp(a: Quat, b: Quat, t: number): this {
    let bx = b.x
    let by = b.y
    let bz = b.z
    let bw = b.w
    let cos = a.x * bx + a.y * by + a.z * bz + a.w * bw
    if (cos < 0) {
      cos = -cos
      bx = -bx
      by = -by
      bz = -bz
      bw = -bw
    }
    if (cos > 0.9995) {
      this.x = a.x + (bx - a.x) * t
      this.y = a.y + (by - a.y) * t
      this.z = a.z + (bz - a.z) * t
      this.w = a.w + (bw - a.w) * t
      return this.normalizeMut()
    }
    const theta = Math.acos(Math.min(1, cos))
    const s = Math.sin(theta)
    const w1 = Math.sin((1 - t) * theta) / s
    const w2 = Math.sin(t * theta) / s
    this.x = a.x * w1 + bx * w2
    this.y = a.y * w1 + by * w2
    this.z = a.z * w1 + bz * w2
    this.w = a.w * w1 + bw * w2
    return this
  }
}

/** PRD 中的 QuaternionD 名称。 */
export { Quat as QuaternionD }
