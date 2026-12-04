import { Matrix4, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { Mat4, Quat, Vec3 } from '../src/core/math64'
import { cameraRelativeMatrix, cameraRelativePosition } from '../src/core/floating-origin/relative'

describe('math64', () => {
  it('旋转、叉乘和长度符合右手系', () => {
    const right = Vec3.up().cross(new Vec3(0, 0, 1))
    expect(right.x).toBeCloseTo(1)
    expect(right.y).toBeCloseTo(0)
    expect(right.z).toBeCloseTo(0)

    const turned = Quat.fromAxisAngle(Vec3.up(), Math.PI / 2).rotate(new Vec3(1, 0, 0))
    expect(turned.x).toBeCloseTo(0, 6)
    expect(turned.z).toBeCloseTo(-1, 6)

    const three = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
    const ours = Quat.fromAxisAngle(new Vec3(0, 1, 0), Math.PI / 2)
    expect(ours.x).toBeCloseTo(three.x, 7)
    expect(ours.y).toBeCloseTo(three.y, 7)
    expect(ours.w).toBeCloseTo(three.w, 7)
    const tv = new Vector3(0.2, -0.4, 0.8).applyQuaternion(three)
    const ov = ours.rotate(new Vec3(0.2, -0.4, 0.8))
    expect(ov.x).toBeCloseTo(tv.x, 6)
    expect(ov.y).toBeCloseTo(tv.y, 6)
    expect(ov.z).toBeCloseTo(tv.z, 6)
  })

  it('刚体矩阵与 Three.js 在普通尺度上一致，逆矩阵能还原点', () => {
    const position = new Vec3(4, -2, 7)
    const rotation = Quat.fromAxisAngle(new Vec3(0.2, 0.8, -0.1), 0.7).normalizeMut()
    const matrix = new Mat4().compose(position, rotation)
    const point = new Vec3(1.5, -3, 2)
    const transformed = matrix.transformPoint(point)
    const restored = matrix.clone().invertRigid().transformPoint(transformed)
    expect(restored.x).toBeCloseTo(point.x, 8)
    expect(restored.y).toBeCloseTo(point.y, 8)
    expect(restored.z).toBeCloseTo(point.z, 8)

    const threeMatrix = new Matrix4().compose(
      new Vector3(position.x, position.y, position.z),
      new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w),
      new Vector3(1, 1, 1),
    )
    const ours = matrix.toFloat32Array()
    for (let i = 0; i < 16; i++) expect(ours[i]!).toBeCloseTo(threeMatrix.elements[i]!, 5)
  })

  it('slerp 在 0 和 1 处贴住端点', () => {
    const a = Quat.identity()
    const b = Quat.fromAxisAngle(Vec3.up(), Math.PI / 2)
    const start = new Quat().slerp(a, b, 0)
    const end = new Quat().slerp(a, b, 1)
    expect(start.w).toBeCloseTo(a.w, 6)
    expect(end.y).toBeCloseTo(b.y, 6)
    expect(end.w).toBeCloseTo(b.w, 6)
  })
})

describe('floating origin', () => {
  it('10^9 米处相距 10 米的两个点，相对坐标仍是 10 米', () => {
    const camera = new Vec3(1e9, 0, 0)
    const a = new Vec3(1e9, 0, 0)
    const b = new Vec3(1e9 + 10, 4, -3)
    const relA = cameraRelativePosition(camera, Quat.identity(), a)
    const relB = cameraRelativePosition(camera, Quat.identity(), b)
    const distance = relA.distance(relB)
    expect(distance).toBeCloseTo(a.distance(b), 6)

    const floatDistance = Math.hypot(
      Math.fround(relA.x) - Math.fround(relB.x),
      Math.fround(relA.y) - Math.fround(relB.y),
      Math.fround(relA.z) - Math.fround(relB.z),
    )
    expect(Math.abs(floatDistance - a.distance(b))).toBeLessThan(1e-3)

    expect(Math.fround(b.x) - Math.fround(a.x)).toBe(0)
  })

  it('相机在 10^9 米附近每厘米移动，相对坐标跟着走，不会按 Float32 跳格', () => {
    const object = new Vec3(1e9, 2, 0)
    let previous = cameraRelativePosition(new Vec3(1e9 - 5, 0, 0), Quat.identity(), object).x
    for (let step = 1; step <= 20; step++) {
      const camera = new Vec3(1e9 - 5 + step * 0.01, 0, 0)
      const relative = cameraRelativePosition(camera, Quat.identity(), object).x
      expect(Math.abs(previous - relative - 0.01)).toBeLessThan(1e-6)
      previous = relative
    }
  })

  it('相对矩阵与 Float64 手算一致，并带上相机朝向', () => {
    const cameraPos = new Vec3(1e9, -20, 4)
    const cameraRot = Quat.fromAxisAngle(Vec3.up(), Math.PI / 2)
    const worldPos = new Vec3(1e9, -20, 14)
    const worldRot = Quat.identity()
    const matrix = cameraRelativeMatrix(cameraPos, cameraRot, worldPos, worldRot)
    const expected = cameraRot.invert().rotate(worldPos.sub(cameraPos))
    expect(matrix.m[12]).toBeCloseTo(expected.x, 6)
    expect(matrix.m[13]).toBeCloseTo(expected.y, 6)
    expect(matrix.m[14]).toBeCloseTo(expected.z, 6)
    expect(Math.hypot(matrix.m[12]!, matrix.m[13]!, matrix.m[14]!)).toBeCloseTo(10, 6)
  })
})
