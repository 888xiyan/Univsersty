import { describe, expect, it } from 'vitest'
import { Vec3 } from '../src/core/math64'
import { clampChaseYaw, driveCameraLocal, orbitChaseOffset } from '../src/game/camera/drive'
import { lookRotation } from '../src/game/camera/look'
import { columnSeparation } from '../src/physics/ColumnContact'
import { stepFlight, type FlightState } from '../src/physics/FlightBody'
import { boxProbes, probeWorld } from '../src/physics/ContactProbes'
import { directionOnSphere, faceOfDirection } from '../src/world/celestial/CubeSphere'
import { nearChunkKey, nearChunksAround } from '../src/world/celestial/NearField'
import { l3BlockSize, shellGrid } from '../src/world/celestial/VoxelLod'
import { buildColumnPatch } from '../src/world/celestial/VoxelShell'
import { planarBasis, stepWalk } from '../src/world/entity/Walker'
import { createIoBody } from '../src/world/io/createIo'

const PROBES = boxProbes(new Vec3(1.5, 0.8, 3))

describe('载具朝向和环视', () => {
  it('第三人称镜头在船尾，正推力的机头朝相反方向', () => {
    const camera = driveCameraLocal(1.6, 6, 0)
    expect(camera.z).toBeGreaterThan(1)
    expect(camera.dot(new Vec3(0, 0, -1))).toBeLessThan(0)
    const pulled = driveCameraLocal(1.6, 6, 1)
    expect(pulled.z).toBeGreaterThan(camera.z)
  })

  it('鼠标偏航把镜头转到侧面，并停在角度限制上', () => {
    const behind = driveCameraLocal(1.6, 6, 0)
    const side = orbitChaseOffset(behind, 1.2)
    expect(Math.abs(side.x)).toBeGreaterThan(1)
    expect(side.y).toBeCloseTo(behind.y, 5)
    expect(clampChaseYaw(4)).toBeCloseTo(2.2, 5)
    expect(clampChaseYaw(-4)).toBeCloseTo(-2.2, 5)
  })
})

describe('近处方块', () => {
  it('小步移动不改块列表，走远一块后大部分块还在', () => {
    const radius = 6_000
    const origin = new Vec3(0, 0, radius + 20)
    const here = nearChunksAround(origin, radius).map(nearChunkKey)
    const nudged = nearChunksAround(origin.add(new Vec3(1, 0, 0)), radius).map(nearChunkKey)
    expect(here.join('|')).toBe(nudged.join('|'))
    expect(here.length).toBeGreaterThan(4)
    expect(here.length).toBeLessThan(36)
    const shifted = new Set(nearChunksAround(origin.add(new Vec3(80, 0, 0)), radius).map(nearChunkKey))
    const kept = here.filter((key) => shifted.has(key)).length
    expect(kept).toBeGreaterThan(here.length / 2)
    expect(kept).toBeLessThan(here.length)
  })

  it('单块有顶面，不用为这一步重做整层壳', () => {
    const body = createIoBody()
    const around = nearChunksAround(new Vec3(0, 0, body.radius + 30), body.radius)
    const patch = buildColumnPatch(
      { radius: body.radius, cameraLocal: new Vec3(0, 0, body.radius + 30), sample: (dir) => body.surfaceSample(dir) },
      around[0]!,
    )
    expect(patch.quads).toBeGreaterThan(0)
    expect(patch.cells).toBeLessThan(400)
  })
})

describe('方块柱碰撞', () => {
  it('平地上带半径走路仍贴着高度', () => {
    const planet = new Vec3()
    let feet = new Vec3(0, 0, 100)
    for (let step = 0; step < 60; step++) feet = stepWalk(feet, 0, 0, 1, 1 / 60, planet, () => 100, [], 6_000)
    expect(Math.abs(feet.length() - 100)).toBeLessThan(1e-3)
    expect(feet.distance(new Vec3(0, 0, 100))).toBeGreaterThan(4)
  })

  it('高出一块以上的邻柱挡住脚，脚留在矮柱上', () => {
    const radius = 6_000
    const cells = shellGrid(radius).l3
    const block = l3BlockSize(radius)
    const tallI = 400
    const tallJ = 400
    const heightAt = cliff(cells, tallI, radius + block * 4, radius)
    const stand = directionOnSphere(4, cellU(cells, tallI - 1, 0.72), cellV(cells, tallJ, 0.5))
    const into = directionOnSphere(4, cellU(cells, tallI, 0.5), cellV(cells, tallJ, 0.5))
    const toward = into.sub(stand.scale(into.dot(stand))).normalize()
    const { east, north } = planarBasis(stand)
    const yaw = Math.atan2(toward.dot(east), toward.dot(north))
    let feet = stand.scale(radius)
    for (let step = 0; step < 80; step++) feet = stepWalk(feet, yaw, 0, 1, 1 / 30, new Vec3(), heightAt, [], radius)
    expect(feet.length()).toBeLessThan(radius + block * 1.5)
    const placed = faceOfDirection(feet.normalize())
    const endI = Math.floor(((placed.u + 1) / 2) * cells)
    expect(placed.face === 4 && endI >= tallI).toBe(false)
  })

  it('只高一块时可以迈上去', () => {
    const radius = 6_000
    const cells = shellGrid(radius).l3
    const block = l3BlockSize(radius)
    const tallI = 400
    const tallJ = 400
    const heightAt = cliff(cells, tallI, radius + block, radius)
    const stand = directionOnSphere(4, cellU(cells, tallI - 1, 0.82), cellV(cells, tallJ, 0.5))
    const into = directionOnSphere(4, cellU(cells, tallI, 0.5), cellV(cells, tallJ, 0.5))
    const toward = into.sub(stand.scale(into.dot(stand))).normalize()
    const { east, north } = planarBasis(stand)
    const yaw = Math.atan2(toward.dot(east), toward.dot(north))
    let feet = stand.scale(radius)
    for (let step = 0; step < 40; step++) feet = stepWalk(feet, yaw, 0, 1, 1 / 30, new Vec3(), heightAt, [], radius)
    expect(feet.length()).toBeGreaterThan(radius + block * 0.8)
  })

  it('探针埋进高柱侧壁时被推到柱外', () => {
    const radius = 6_000
    const cells = shellGrid(radius).l3
    const block = l3BlockSize(radius)
    const tallI = 400
    const tallJ = 400
    const heightAt = cliff(cells, tallI, radius + block * 4, radius)
    const dir = directionOnSphere(4, cellU(cells, tallI, 0.08), cellV(cells, tallJ, 0.5))
    const point = dir.scale(radius + 1)
    const push = columnSeparation(point, new Vec3(), radius, heightAt, 0.35)
    expect(push.point.length()).toBeLessThan(radius + block * 2)
    expect(push.point.length()).toBeGreaterThanOrEqual(heightAt(push.point.normalize()) - 0.05)
  })

  it('平球带半径时飞船仍停在地表之上', () => {
    let state: FlightState = {
      position: new Vec3(0, 130, 0),
      velocity: new Vec3(0, -4, 0),
      rotation: lookRotation(new Vec3(0, 1, 0), new Vec3(0, 0, -1)),
      shield: 100,
    }
    let grounded = false
    for (let step = 0; step < 160; step++) {
      const next = stepFlight(
        state,
        { thrust: 0, pitch: 0, yaw: 0, roll: 0 },
        0.05,
        { planetPos: new Vec3(), heightAt: () => 100, gravity: 9, surfaceRadius: 6_000 },
        PROBES,
      )
      state = next
      grounded = next.grounded
    }
    expect(grounded).toBe(true)
    let lowest = Infinity
    for (const probe of PROBES) lowest = Math.min(lowest, probeWorld(state.position, state.rotation, probe).y)
    expect(lowest).toBeGreaterThanOrEqual(99.9)
    expect(lowest).toBeLessThan(102)
  })
})

function cellU(cells: number, i: number, frac: number): number {
  return -1 + ((i + frac) / cells) * 2
}

function cellV(cells: number, j: number, frac: number): number {
  return -1 + ((j + frac) / cells) * 2
}

function cliff(cells: number, tallI: number, tall: number, low: number): (dir: Vec3) => number {
  return (dir) => {
    const placed = faceOfDirection(dir.normalize())
    const i = Math.floor(((placed.u + 1) / 2) * cells)
    return placed.face === 4 && i >= tallI ? tall : low
  }
}
