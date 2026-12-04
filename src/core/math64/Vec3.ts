/** 逻辑层三维向量。分量是 JS number（Float64），禁止拿去直接写 Three.js 全局坐标。 */
export class Vec3 {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}

  static zero(): Vec3 {
    return new Vec3()
  }

  static up(): Vec3 {
    return new Vec3(0, 1, 0)
  }

  clone(): Vec3 {
    return new Vec3(this.x, this.y, this.z)
  }

  set(x: number, y: number, z: number): this {
    this.x = x
    this.y = y
    this.z = z
    return this
  }

  copy(v: Vec3): this {
    this.x = v.x
    this.y = v.y
    this.z = v.z
    return this
  }

  add(v: Vec3): Vec3 {
    return new Vec3(this.x + v.x, this.y + v.y, this.z + v.z)
  }

  addMut(v: Vec3): this {
    this.x += v.x
    this.y += v.y
    this.z += v.z
    return this
  }

  sub(v: Vec3): Vec3 {
    return new Vec3(this.x - v.x, this.y - v.y, this.z - v.z)
  }

  subMut(v: Vec3): this {
    this.x -= v.x
    this.y -= v.y
    this.z -= v.z
    return this
  }

  scale(s: number): Vec3 {
    return new Vec3(this.x * s, this.y * s, this.z * s)
  }

  scaleMut(s: number): this {
    this.x *= s
    this.y *= s
    this.z *= s
    return this
  }

  negate(): Vec3 {
    return new Vec3(-this.x, -this.y, -this.z)
  }

  dot(v: Vec3): number {
    return this.x * v.x + this.y * v.y + this.z * v.z
  }

  cross(v: Vec3): Vec3 {
    return new Vec3(
      this.y * v.z - this.z * v.y,
      this.z * v.x - this.x * v.z,
      this.x * v.y - this.y * v.x,
    )
  }

  crossInto(v: Vec3, out: Vec3): Vec3 {
    const x = this.y * v.z - this.z * v.y
    const y = this.z * v.x - this.x * v.z
    const z = this.x * v.y - this.y * v.x
    out.x = x
    out.y = y
    out.z = z
    return out
  }

  lengthSq(): number {
    return this.x * this.x + this.y * this.y + this.z * this.z
  }

  length(): number {
    return Math.hypot(this.x, this.y, this.z)
  }

  distance(v: Vec3): number {
    return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z)
  }

  normalize(): Vec3 {
    const len = this.length()
    if (len === 0) return new Vec3()
    return this.scale(1 / len)
  }

  normalizeMut(): this {
    const len = this.length()
    if (len === 0) return this.set(0, 0, 0)
    return this.scaleMut(1 / len)
  }

  lerp(v: Vec3, t: number): Vec3 {
    return new Vec3(
      this.x + (v.x - this.x) * t,
      this.y + (v.y - this.y) * t,
      this.z + (v.z - this.z) * t,
    )
  }
}

/** PRD 中的 Vector3D 名称。 */
export { Vec3 as Vector3D }
