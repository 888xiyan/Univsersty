import { describe, expect, it } from 'vitest'
import { GRAVITY_PLANAR } from '../src/core/container/GravityModel'
import { desiredParent, reparent, stepUp } from '../src/core/container/Reparenting'
import { SpaceContainer } from '../src/core/container/SpaceContainer'
import { updateTransforms } from '../src/core/container/TransformTree'
import { Quat, Vec3 } from '../src/core/math64'

function closeVec(actual: Vec3, x: number, y: number, z: number, digits = 5) {
  expect(actual.x).toBeCloseTo(x, digits)
  expect(actual.y).toBeCloseTo(y, digits)
  expect(actual.z).toBeCloseTo(z, digits)
}

describe('SpaceContainer', () => {
  it('子节点世界速度包含父节点角速度 ω × r', () => {
    const universe = new SpaceContainer('宇宙')
    universe.infinite = true
    const ship = new SpaceContainer('飞船')
    ship.localPos.set(100, 0, 0)
    ship.localRot = Quat.fromAxisAngle(Vec3.up(), Math.PI / 2)
    ship.localVel.set(0, 0, 5)
    ship.localAngVel.set(0, 2, 0)
    universe.addChild(ship)

    const player = new SpaceContainer('乘员')
    player.localPos.set(2, 0, 0)
    ship.addChild(player)
    updateTransforms(universe)

    closeVec(player.worldPos, 100, 0, -2)
    closeVec(player.worldVel, -4, 0, 5)
  })

  it('重绑定后世界位置和速度连续，再更新变换也不跳', () => {
    const universe = new SpaceContainer('宇宙')
    universe.infinite = true
    const ship = new SpaceContainer('飞船')
    ship.shape = 'box'
    ship.halfExtents.set(4, 2, 6)
    ship.boundingRadius = ship.halfExtents.length()
    ship.gravity = GRAVITY_PLANAR
    ship.localPos.set(30, 0, -8)
    ship.localRot = Quat.fromAxisAngle(new Vec3(0, 0, 1), 0.4)
    ship.localVel.set(3, -1, 2)
    ship.localAngVel.set(0, 0.5, 1.2)
    universe.addChild(ship)

    const player = new SpaceContainer('乘员')
    player.localPos.set(1.2, 0.4, -2)
    player.localRot = Quat.fromAxisAngle(Vec3.up(), 0.3)
    player.localVel.set(0.5, 0, -0.25)
    ship.addChild(player)
    updateTransforms(universe)

    const pos = player.worldPos.clone()
    const vel = player.worldVel.clone()
    const rot = player.worldRot.clone()
    reparent(player, universe)
    updateTransforms(universe)

    closeVec(player.worldPos, pos.x, pos.y, pos.z, 6)
    closeVec(player.worldVel, vel.x, vel.y, vel.z, 6)
    expect(player.worldRot.dot(rot)).toBeCloseTo(1, 6)
    expect(player.parent).toBe(universe)
  })

  it('走出盒子后父节点变成宇宙，走回去又能进船', () => {
    const universe = new SpaceContainer('宇宙')
    universe.infinite = true
    const ship = new SpaceContainer('飞船')
    ship.shape = 'box'
    ship.halfExtents.set(2, 2, 2)
    ship.boundingRadius = 4
    universe.addChild(ship)
    const player = new SpaceContainer('乘员')
    player.localPos.set(0, 0, 0)
    ship.addChild(player)
    updateTransforms(universe)

    expect(desiredParent(player, universe, player.worldPos)).toBe(ship)

    player.localPos.set(0, 0, 5)
    updateTransforms(universe)
    expect(desiredParent(player, universe, player.worldPos)).toBe(universe)

    reparent(player, universe)
    updateTransforms(universe)
    player.localPos.set(0, 0, 0)
    updateTransforms(universe)
    expect(desiredParent(player, universe, player.worldPos)).toBe(ship)
  })

  it('Up 向量在 0.5 秒内完成过渡', () => {
    const current = new Vec3(0, 1, 0)
    const target = new Vec3(1, 0, 0)
    const next = stepUp(current, target, 0.5, 0.5)
    expect(next.x).toBeCloseTo(1, 5)
    expect(next.y).toBeCloseTo(0, 5)
  })
})
