import { describe, expect, it } from 'vitest'
import { commitWorldPose, desiredParent, reparent } from '../src/core/container/Reparenting'
import { SpaceContainer } from '../src/core/container/SpaceContainer'
import { updateTransforms } from '../src/core/container/TransformTree'
import { cameraRelativePosition } from '../src/core/floating-origin/relative'
import { ocsTransition } from '../src/core/streaming/OcsScheduler'
import { Quat, Vec3 } from '../src/core/math64'
import { driveCameraLocal } from '../src/game/camera/drive'
import { lookRotation } from '../src/game/camera/look'
import { boxProbes, probeWorld } from '../src/physics/ContactProbes'
import { FLIGHT_GRAVITY, HARD_LANDING_SPEED, stepFlight, type FlightState } from '../src/physics/FlightBody'
import { poseRover } from '../src/physics/RoverPose'
import { pushVehicleCorners } from '../src/physics/VoxelContact'
import { eccentricAnomaly, keplerPosition, type KeplerElements } from '../src/world/solarsystem/OrbitAnalytic'
import { createSolSystem, parentChain, placeOrbits, SOL_ANCHOR } from '../src/world/solarsystem/SolSystem'
import { sectorIndex, sectorKind } from '../src/world/universe/SectorGrid'

const PROBES = boxProbes(new Vec3(1.5, 0.8, 3))

describe('P1 P2 飞船着陆', () => {
  it('低速落向高度函数后停在地表之上', () => {
    let state = flight(new Vec3(0, 130, 0), new Vec3(0, -4, 0))
    let grounded = false
    for (let step = 0; step < 160; step++) {
      const next = stepFlight(state, { thrust: 0, pitch: 0, yaw: 0, roll: 0 }, 0.05, flatWorld(), PROBES)
      state = next
      grounded = next.grounded
    }
    expect(grounded).toBe(true)
    expect(lowestProbe(state)).toBeGreaterThanOrEqual(99.9)
    expect(lowestProbe(state)).toBeLessThan(102)
    expect(Math.abs(state.velocity.y)).toBeLessThan(2)
  })

  it('超速触地会扣护盾并留下日志', () => {
    const state = flight(new Vec3(0, 102, 0), new Vec3(0, -40, 0))
    const next = stepFlight(state, { thrust: 0, pitch: 0, yaw: 0, roll: 0 }, 0.05, flatWorld(), PROBES)
    expect(next.impact).toBeGreaterThanOrEqual(HARD_LANDING_SPEED)
    expect(next.shield).toBeLessThan(100)
    expect(next.log).toContain('硬着陆')
  })

  it('机头插进地表时会被收回接触法线', () => {
    let state = flight(new Vec3(0, 101.2, 0), new Vec3(0, -1, 0))
    state.rotation = state.rotation.multiplyNew(Quat.fromAxisAngle(new Vec3(1, 0, 0), -0.8))
    const before = state.rotation.rotate(new Vec3(0, 0, -1)).dot(new Vec3(0, 1, 0))
    expect(before).toBeLessThan(-0.4)
    for (let step = 0; step < 8; step++) {
      state = stepFlight(state, { thrust: 0, pitch: 0, yaw: 0, roll: 0 }, 0.05, flatWorld(), PROBES)
    }
    const after = state.rotation.rotate(new Vec3(0, 0, -1)).dot(state.position.normalize())
    expect(after).toBeGreaterThan(before + 0.2)
    expect(lowestProbe(state)).toBeGreaterThanOrEqual(99.9)
  })
})

describe('P3 探测车贴地', () => {
  it('坡面上四轮靠近高度函数，车体跟着倾斜', () => {
    const planet = new Vec3()
    const heightAt = (dir: Vec3) => 200 + 40 * dir.x
    const pose = poseRover(planet, heightAt, new Vec3(0, 0, 200), Math.PI / 2, { wheelbase: 4, track: 2, ride: 0.8 })
    const wheels = [
      new Vec3(-1, -0.8, -2),
      new Vec3(1, -0.8, -2),
      new Vec3(-1, -0.8, 2),
      new Vec3(1, -0.8, 2),
    ]
    for (const wheel of wheels) {
      const point = pose.position.add(pose.rotation.rotate(wheel))
      const dir = point.sub(planet).normalize()
      expect(Math.abs(point.length() - heightAt(dir))).toBeLessThan(1.2)
    }
    const up = pose.rotation.rotate(new Vec3(0, 1, 0))
    expect(Math.abs(up.dot(new Vec3(0, 0, 1)))).toBeLessThan(0.999)
  })

  it('轮子跨过窄脊时车腹不被埋进高度函数', () => {
    const planet = new Vec3()
    const spec = { wheelbase: 4, track: 2, ride: 0.8 }
    const heightAt = (dir: Vec3) => {
      const n = dir.normalize()
      return 200 + (Math.hypot(n.x, n.y) < 0.004 ? 5 : 0)
    }
    const pose = poseRover(planet, heightAt, new Vec3(0, 0, 200), 0, spec)
    const belly = pose.position.add(pose.rotation.rotate(new Vec3(0, -spec.ride + 0.15, 0)))
    const dir = belly.sub(planet).normalize()
    expect(belly.length() - heightAt(dir)).toBeGreaterThan(-0.4)
  })
})

describe('P4 P5 角点推回', () => {
  it('粗筛没交上就不查体素，交上后推出 1 格', () => {
    const corners = [new Vec3(0.6, -0.3, -0.3)]
    const far = pushVehicleCorners(
      new Vec3(0.2, 0.5, 0.5),
      Quat.identity(),
      corners,
      1,
      () => true,
      (point) => point,
      (point) => point,
      { minX: 40, minY: 40, minZ: 40, maxX: 48, maxY: 48, maxZ: 48 },
    )
    expect(far.pushed).toBe(false)

    const hit = pushVehicleCorners(
      new Vec3(0.2, 0.5, 0.5),
      Quat.identity(),
      corners,
      1,
      (x, y, z) => x === 0 && y === 0 && z === 0,
      (point) => point,
      (point) => point,
      { minX: -2, minY: -2, minZ: -2, maxX: 4, maxY: 4, maxZ: 4 },
    )
    expect(hit.pushed).toBe(true)
    expect(hit.clearVelocity).toBe(true)
    expect(hit.position.x).toBeCloseTo(1.2, 5)
    const again = pushVehicleCorners(
      hit.position,
      Quat.identity(),
      corners,
      1,
      (x, y, z) => x === 0 && y === 0 && z === 0,
      (point) => point,
      (point) => point,
      null,
    )
    expect(again.pushed).toBe(false)
  })

  it('角点在空格里、车体中心进墙时仍被推出', () => {
    const corners = [
      new Vec3(-1.2, -0.4, -0.4),
      new Vec3(1.2, -0.4, -0.4),
      new Vec3(-1.2, 0.4, -0.4),
      new Vec3(1.2, 0.4, -0.4),
      new Vec3(-1.2, -0.4, 0.4),
      new Vec3(1.2, -0.4, 0.4),
      new Vec3(-1.2, 0.4, 0.4),
      new Vec3(1.2, 0.4, 0.4),
    ]
    const hit = pushVehicleCorners(
      new Vec3(),
      Quat.identity(),
      corners,
      1,
      (x, y, z) => x === 0 && y === 0 && z === 0,
      (point) => point,
      (point) => point,
      null,
    )
    expect(hit.pushed).toBe(true)
    expect(hit.position.length()).toBeGreaterThan(0.5)
  })
})

describe('P6 太阳系父链', () => {
  it('近地父节点是木卫一，飞到火星后父链换成火星', () => {
    const system = createSolSystem()
    placeOrbits(system, 0)
    updateTransforms(system.universe)
    const io = system.byId.get('io')!
    const mars = system.byId.get('mars')!
    const ship = new SpaceContainer('侦查艇')
    system.universe.addChild(ship)
    const ioDir = new Vec3(0, 0, 1)
    const ioPoint = io.body.worldPos.add(ioDir.scale(io.body.getHeightAtDirection(ioDir) + 8))
    expect(desiredParent(ship, system.universe, ioPoint).name).toBe('木卫一')
    expect(parentChain(io.body)).toEqual(['宇宙', '太阳系', '木星', '木卫一'])

    const marsDir = new Vec3(0, 0, 1)
    const marsPoint = mars.body.worldPos.add(marsDir.scale(mars.body.radius))
    expect(desiredParent(ship, system.universe, marsPoint).name).toBe('火星')
    expect(parentChain(mars.body).includes('木卫一')).toBe(false)
  })

  it('停在木卫一上的船会跟着解析轨道走，出舱后世界速度还在', () => {
    const system = createSolSystem()
    placeOrbits(system, 0)
    const io = system.byId.get('io')!.body
    const bay = new SpaceContainer('机库')
    bay.localPos.set(4, 0, 0)
    bay.localAngVel.set(0, 0.5, 0)
    io.addChild(bay)
    const ship = new SpaceContainer('侦查艇')
    ship.localPos.set(0, 0, 6_500)
    io.addChild(ship)
    updateTransforms(system.universe)
    const before = ship.worldPos.clone()
    const ioBefore = io.worldPos.clone()
    placeOrbits(system, 8_000)
    updateTransforms(system.universe)
    expect(ship.localPos.z).toBeCloseTo(6_500, 4)
    expect(ship.worldPos.sub(before).distance(io.worldPos.sub(ioBefore))).toBeLessThan(0.01)

    const crew = new SpaceContainer('乘员')
    crew.localPos.set(1.5, 0, 0)
    crew.localVel.set(0, 0, 2)
    bay.addChild(crew)
    updateTransforms(system.universe)
    const velocity = crew.worldVel.clone()
    reparent(crew, system.universe)
    updateTransforms(system.universe)
    expect(crew.worldVel.distance(velocity)).toBeLessThan(1e-6)
    expect(crew.parent).toBe(system.universe)
  })
})

describe('P7 与轨道', () => {
  it('1e8 米处惯性飞行不丢米，相机相对位移仍是小数值', () => {
    let state = flight(new Vec3(1e8, 0, 0), new Vec3(0, 0, 12))
    for (let step = 0; step < 120; step++) {
      state = stepFlight(state, { thrust: 0, pitch: 0, yaw: 0, roll: 0 }, 1 / 60, { planetPos: null, heightAt: null, gravity: 0 }, PROBES)
    }
    expect(state.position.x).toBe(1e8)
    expect(state.position.z).toBeCloseTo(24, 6)
    expect(state.velocity.z).toBeCloseTo(12, 6)
    const ahead = state.position.add(new Vec3(0, 0, 4))
    const relative = cameraRelativePosition(state.position, state.rotation, ahead)
    expect(relative.length()).toBeCloseTo(4, 5)
    expect(Math.fround(relative.z)).toBeCloseTo(relative.z, 5)
  })

  it('正圆轨道随时可算，Sector (0,0,0) 才是太阳系', () => {
    const circular: KeplerElements = {
      semiMajor: 1_000,
      eccentricity: 0,
      inclination: 0,
      ascendingNode: 0,
      argPeriapsis: 0,
      meanAnomaly0: 0,
      epoch: 0,
      meanMotion: Math.PI / 2,
    }
    expect(keplerPosition(circular, 0).x).toBeCloseTo(1_000, 6)
    expect(keplerPosition(circular, 1).y).toBeCloseTo(1_000, 6)
    const again = keplerPosition(circular, 1)
    expect(again.distance(keplerPosition(circular, 1))).toBe(0)
    const eccentric: KeplerElements = { ...circular, eccentricity: 0.5, meanMotion: 0 }
    expect(eccentricAnomaly(0, 0.5)).toBeCloseTo(0, 8)
    expect(keplerPosition(eccentric, 0).length()).toBeCloseTo(500, 4)

    expect(sectorIndex(SOL_ANCHOR.x, SOL_ANCHOR.y, SOL_ANCHOR.z)).toEqual([0, 0, 0])
    expect(sectorKind(0, 0, 0)).toBe('sol')
    expect(sectorKind(10, 0, 0)).toBe('procedural')
    expect(driveCameraLocal(2, 8, 0).z).toBeCloseTo(17.6, 5)
    expect(driveCameraLocal(2, 8, 1).z).toBeGreaterThan(driveCameraLocal(2, 8, 0).z)
  })

  it('从地表抬头加速再落回，探针不埋进高度函数', () => {
    let state = flight(new Vec3(0, 112, 0), new Vec3())
    state.rotation = lookRotation(new Vec3(0, 0, 1), new Vec3(0, 1, 0))
    let peak = altitude(state.position)
    for (let step = 0; step < 80; step++) {
      const next = stepFlight(state, { thrust: 1, pitch: 0, yaw: 0, roll: 0 }, 0.05, flatWorld(), PROBES)
      state = next
      peak = Math.max(peak, altitude(next.position))
    }
    expect(peak).toBeGreaterThan(180)
    for (let step = 0; step < 80; step++) {
      const outward = state.velocity.dot(state.position.normalize())
      if (outward <= 2) break
      state = stepFlight(state, { thrust: -1, pitch: 0, yaw: 0, roll: 0 }, 0.05, flatWorld(), PROBES)
    }
    const up = state.position.normalize()
    state.rotation = lookRotation(up, new Vec3(1, 0, 0))
    let grounded = false
    for (let step = 0; step < 240; step++) {
      const next = stepFlight(state, { thrust: 0, pitch: 0, yaw: 0, roll: 0 }, 0.05, flatWorld(), PROBES)
      state = next
      grounded = next.grounded
      if (grounded && altitude(next.position) < 15) break
    }
    expect(grounded).toBe(true)
    expect(lowestProbe(state)).toBeGreaterThanOrEqual(99.9)
  })
})

describe('加载', () => {
  it('迟滞带内不卸载，世界位姿可以折回局部', () => {
    expect(ocsTransition(500, 1_000, false)).toBe('load')
    expect(ocsTransition(1_100, 1_000, true)).toBe('keep')
    expect(ocsTransition(1_300, 1_000, true)).toBe('unload')

    const parent = new SpaceContainer('木卫一')
    parent.localPos.set(20, 0, 0)
    const ship = new SpaceContainer('侦查艇')
    parent.addChild(ship)
    updateTransforms(parent)
    ship.worldPos.set(20, 4, 0)
    ship.worldVel.set(0, 0, 3)
    commitWorldPose(ship)
    updateTransforms(parent)
    expect(ship.localPos.y).toBeCloseTo(4, 6)
    expect(ship.worldVel.z).toBeCloseTo(3, 6)
  })
})

function flight(position: Vec3, velocity: Vec3): FlightState {
  return {
    position,
    velocity,
    rotation: lookRotation(new Vec3(0, 1, 0), new Vec3(0, 0, -1)),
    shield: 100,
  }
}

function flatWorld() {
  return { planetPos: new Vec3(), heightAt: () => 100, gravity: FLIGHT_GRAVITY }
}

function lowestProbe(state: FlightState): number {
  let lowest = Infinity
  for (const probe of PROBES) lowest = Math.min(lowest, probeWorld(state.position, state.rotation, probe).y)
  return lowest
}

function altitude(position: Vec3): number {
  return position.length() - 100
}
