import { BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import { commitWorldPose, desiredParent, reparent } from '../../core/container/Reparenting'
import { SpaceContainer } from '../../core/container/SpaceContainer'
import { updateTransforms } from '../../core/container/TransformTree'
import { ocsTransition } from '../../core/streaming/OcsScheduler'
import { Quat, Vec3 } from '../../core/math64'
import { banner, mountDemo } from '../../demos/shared/mount'
import { fmt, fmtVec } from '../../demos/shared/format'
import { PointerInput } from '../../demos/shared/input'
import { startLoop } from '../../demos/shared/loop'
import { createView } from '../../demos/shared/view'
import { clampChaseYaw, driveCameraLocal, orbitChaseOffset } from '../../game/camera/drive'
import { HorizonIndicator } from '../../game/hud/HorizonIndicator'
import { readHorizonVisible, writeHorizonVisible } from '../../game/hud/attitude'
import { lookRotation } from '../../game/camera/look'
import { boxProbes } from '../../physics/ContactProbes'
import { FLIGHT_GRAVITY, stepFlight, type FlightState } from '../../physics/FlightBody'
import { poseRover, stepRover, type RoverSpec } from '../../physics/RoverPose'
import { boxCorners, pushVehicleCorners } from '../../physics/VoxelContact'
import { CelestialRenderer } from '../../render/CelestialRenderer'
import { clampSpringArm } from '../../world/entity/SpringArm'
import { radialUp, yawToward } from '../../world/entity/Walker'
import type { CelestialBody } from '../../world/celestial/CelestialBody'
import { createSolSystem, parentChain, placeOrbits, type SolBody, type SolSystem } from '../../world/solarsystem/SolSystem'
import { sectorIndex } from '../../world/universe/SectorGrid'
import { buildVoxelShell } from '../../world/celestial/VoxelShell'

const SHIP_HALF = new Vec3(1.5, 0.8, 3)
const PROBES = boxProbes(SHIP_HALF)
const CORNERS = boxCorners(SHIP_HALF)
const ROVER: RoverSpec = { wheelbase: 2.2, track: 1.4, ride: 0.55 }

export function startSolScene(): () => void {
  const mount = mountDemo('太阳系')
  const view = createView(mount.canvas)
  view.camera.far = 8_000_000
  view.camera.near = 0.15
  view.camera.updateProjectionMatrix()
  const input = new PointerInput(mount.canvas)
  const stage = mount.canvas.parentElement
  if (!stage) throw new Error('缺少舞台')
  let showHorizon = readHorizonVisible(localStorage)
  const horizon = new HorizonIndicator(stage, showHorizon)
  const renderer = new CelestialRenderer(view.scene, { wireframe: false, gridRes: 5, maxDepth: 5 })
  const system = createSolSystem()
  const io = system.byId.get('io')!
  const bay = new SpaceContainer('机库')
  bay.shape = 'box'
  bay.halfExtents.set(8, 4, 12)
  bay.boundingRadius = bay.halfExtents.length()
  io.body.addChild(bay)
  const ship = new SpaceContainer('侦查艇')
  ship.boundingRadius = 8
  io.body.addChild(ship)

  const impostors = new Map<string, Mesh>()
  const resident = new Map<string, boolean>()
  for (const entry of system.bodies) {
    const mesh = coarseShell(entry.body)
    mesh.frustumCulled = false
    view.scene.add(mesh)
    impostors.set(entry.id, mesh)
    resident.set(entry.id, true)
  }
  const shipMesh = new Mesh(new BoxGeometry(3, 1.6, 6), new MeshBasicMaterial({ color: 0xd8dde6 }))
  const roverMesh = new Mesh(new BoxGeometry(1.4, 0.6, 2.2), new MeshBasicMaterial({ color: 0xe0b15a }))
  const bayMesh = new Mesh(new BoxGeometry(16, 8, 24), new MeshBasicMaterial({ color: 0x8ea0b5, wireframe: true }))
  shipMesh.frustumCulled = false
  roverMesh.frustumCulled = false
  bayMesh.frustumCulled = false
  view.scene.add(shipMesh, roverMesh, bayMesh)

  let time = 0
  let timeScale = 1
  let mode: 'ship' | 'rover' = 'ship'
  let firstPerson = false
  let roverYaw = 0
  let roverSpeed = 0
  let shield = 100
  let grounded = false
  let log = ''
  let focusId = 'io'
  let thrust = 0
  let chaseYaw = 0
  placeOrbits(system, 0)
  updateTransforms(system.universe)
  const spawnUp = new Vec3(0, 0, 1)
  const spawnHeight = io.body.getHeightAtDirection(spawnUp)
  bay.localPos.set(90, 0, spawnHeight + 5)
  ship.worldPos.copy(io.body.worldPos).addMut(spawnUp.scale(spawnHeight + 28))
  ship.worldRot.copy(lookRotation(spawnUp, new Vec3(0, 1, 0)))
  commitWorldPose(ship)
  updateTransforms(system.universe)

  const stop = startLoop((dt) => {
    if (input.consumePress('KeyT')) timeScale = timeScale === 1 ? 200 : 1
    if (input.consumePress('KeyH')) {
      showHorizon = !showHorizon
      writeHorizonVisible(localStorage, showHorizon)
      horizon.setVisible(showHorizon)
    }
    if (input.consumePress('KeyC')) firstPerson = !firstPerson
    if (input.consumePress('KeyG') && (grounded || mode === 'rover')) {
      if (mode === 'ship') {
        const ground = landingBody(system, ship.worldPos)
        const up = ground ? radialUp(ship.worldPos, ground.worldPos) : new Vec3(0, 1, 0)
        roverYaw = yawToward(up, ship.worldRot.rotate(new Vec3(0, 0, -1)))
        roverSpeed = 0
        mode = 'rover'
      } else {
        const ground = landingBody(system, ship.worldPos)
        const up = ground ? radialUp(ship.worldPos, ground.worldPos) : new Vec3(0, 1, 0)
        ship.worldRot.copy(lookRotation(up, ship.worldRot.rotate(new Vec3(0, 0, -1))))
        mode = 'ship'
      }
    }
    if (input.consumePress('KeyF')) renderer.setWireframe(!renderer.wireframe)

    time += dt * timeScale
    placeOrbits(system, time)
    updateTransforms(system.universe)
    const planet = landingBody(system, ship.worldPos)
    const look = input.consumeLook()
    if (!firstPerson) chaseYaw = clampChaseYaw(chaseYaw + look.x * 0.0022)
    thrust = input.down('KeyW') ? 1 : input.down('KeyS') ? -1 : 0
    const yawRate = (input.down('KeyA') ? 1 : 0) - (input.down('KeyD') ? 1 : 0)

    if (mode === 'ship') {
      const pitch = (input.down('KeyQ') ? 1 : 0) - (input.down('KeyE') ? 1 : 0)
      const flight = readFlight(ship, shield)
      const stepped = stepFlight(
        flight,
        { thrust, pitch: pitch * 0.9, yaw: yawRate * 0.9, roll: 0 },
        dt,
        {
          planetPos: planet ? planet.worldPos : null,
          heightAt: planet ? (dir) => planet.getHeightAtDirection(dir) : null,
          gravity: planet ? FLIGHT_GRAVITY : 0,
          surfaceRadius: planet ? planet.radius : 0,
        },
        PROBES,
      )
      const ejected = ejectFromBay(stepped.position, stepped.velocity, stepped.rotation, bay)
      ship.worldPos.copy(ejected.position)
      ship.worldVel.copy(ejected.velocity)
      ship.worldRot.copy(stepped.rotation)
      shield = stepped.shield
      grounded = stepped.grounded
      if (stepped.log) log = stepped.log
    } else if (planet) {
      const rover = stepRover(ship.worldPos, roverYaw, roverSpeed, thrust, yawRate * 0.8, dt, planet.worldPos, (dir) => planet.getHeightAtDirection(dir), ROVER, planet.radius)
      const ejected = ejectFromBay(rover.position, rover.rotation.rotate(new Vec3(0, 0, -rover.speed)), rover.rotation, bay)
      ship.worldPos.copy(ejected.position)
      ship.worldRot.copy(rover.rotation)
      ship.worldVel.copy(ejected.velocity)
      roverYaw = rover.yaw
      roverSpeed = ejected.blocked ? 0 : rover.speed
      grounded = true
    }

    const nextParent = desiredParent(ship, system.universe, ship.worldPos)
    if (nextParent !== ship.parent) reparent(ship, nextParent)
    else commitWorldPose(ship)

    const camera = frameCamera(ship, planet, firstPerson, thrust, chaseYaw)
    view.floating.setCamera(camera.position, camera.rotation)
    view.floating.pinCamera(view.camera)
    view.stars.update(camera.rotation)
    view.updateSun(camera.rotation)

    let focus = io
    let focusDistance = Infinity
    for (const entry of system.bodies) {
      const distance = camera.position.distance(entry.body.worldPos)
      if (distance < focusDistance) {
        focus = entry
        focusDistance = distance
      }
    }
    for (const entry of system.bodies) {
      const distance = camera.position.distance(entry.body.worldPos)
      const wasResident = resident.get(entry.id) ?? false
      let action = ocsTransition(distance, entry.loadRadius, wasResident)
      if (entry.id === focus.id) action = 'load'
      if (action === 'load') resident.set(entry.id, true)
      if (action === 'unload') resident.set(entry.id, false)
    }
    if (focus.id !== focusId) {
      renderer.invalidate()
      focusId = focus.id
    }
    const stats = renderer.update(focus.body, camera.position, view.floating)
    for (const entry of system.bodies) {
      const mesh = impostors.get(entry.id)!
      const show = resident.get(entry.id) === true && (entry.id !== focus.id || stats.leaves < 4)
      mesh.visible = show
      if (show) view.floating.sync(mesh, entry.body.worldPos, entry.body.worldRot)
    }
    view.floating.sync(shipMesh, ship.worldPos, ship.worldRot)
    view.floating.sync(roverMesh, ship.worldPos, ship.worldRot)
    view.floating.sync(bayMesh, bay.worldPos, bay.worldRot)
    shipMesh.visible = mode === 'ship' && !firstPerson
    roverMesh.visible = mode === 'rover' && !firstPerson

    const here = altitudeOf(ship.worldPos, planet)
    const sector = sectorIndex(ship.worldPos.x, ship.worldPos.y, ship.worldPos.z)
    const loaded = system.bodies.filter((entry) => resident.get(entry.id)).map((entry) => entry.body.name)
    mount.setHud(
      [
        banner(),
        'Alpha-4 · 太阳系',
        `档案 Sector (0, 0, 0) · 所在 Sector (${sector[0]}, ${sector[1]}, ${sector[2]})`,
        `父链 ${parentChain(ship).join(' / ')}`,
        mode === 'ship'
          ? `侦查艇 · W 前进 S 后退 · A/D 转向 · 鼠标左右看 · Q/E 俯仰 · C 人称 · G 下车 · T 时间 · H 水平仪${showHorizon ? '开' : '关'}`
          : `探测车 · W 前进 S 后退 · A/D 转向 · 鼠标左右看 · G 回船 · C 人称 · H 水平仪${showHorizon ? '开' : '关'}`,
        here === null ? '深空' : `海拔 ${fmt(here, 1)} m · ${grounded ? '贴地' : '飞行'} · ${planet?.name ?? ''}`,
        `速度 ${fmt(ship.worldVel.length(), 1)} m/s · 护盾 ${shield.toFixed(0)} · T ${time.toFixed(0)} s · ${timeScale}×`,
        `焦点 ${focus.body.name} · ${stats.voxelStage ?? '四叉树'} · 叶子 ${stats.leaves} · 在场 ${loaded.join('、')}`,
        `船位 ${fmtVec(ship.worldPos, 1)}`,
        log || '机库是母舰旁边的线框盒子，飞进去会改挂到机库',
      ].join('\n'),
    )
    const horizonUp = planet ? radialUp(ship.worldPos, planet.worldPos) : new Vec3(0, 1, 0)
    horizon.update(ship.worldRot, horizonUp)
    view.renderer.render(view.scene, view.camera)
  })

  return () => {
    stop()
    horizon.dispose()
    input.dispose()
    renderer.dispose()
    disposeMesh(shipMesh)
    disposeMesh(roverMesh)
    disposeMesh(bayMesh)
    for (const mesh of impostors.values()) disposeMesh(mesh)
    view.dispose()
    mount.dispose()
  }
}

function readFlight(ship: SpaceContainer, shield: number): FlightState {
  return {
    position: ship.worldPos.clone(),
    velocity: ship.worldVel.clone(),
    rotation: ship.worldRot.clone(),
    shield,
  }
}

function landingBody(system: SolSystem, point: Vec3): CelestialBody | null {
  let best: SolBody | null = null
  let gap = Infinity
  for (const entry of system.bodies) {
    const next = point.distance(entry.body.worldPos) - entry.influence
    if (next < gap) {
      gap = next
      best = entry
    }
  }
  if (!best || gap > 0) return null
  return best.body
}

function frameCamera(
  ship: SpaceContainer,
  planet: CelestialBody | null,
  firstPerson: boolean,
  thrust: number,
  chaseYaw: number,
): { position: Vec3; rotation: Quat } {
  if (firstPerson) {
    return {
      position: ship.worldPos.add(ship.worldRot.rotate(new Vec3(0, 0.7, -1.2))),
      rotation: ship.worldRot.clone(),
    }
  }
  const head = ship.worldPos.add(ship.worldRot.rotate(new Vec3(0, 1.2, -0.4)))
  const arm = orbitChaseOffset(driveCameraLocal(1.6, 6, thrust), chaseYaw)
  const desired = ship.worldPos.add(ship.worldRot.rotate(arm))
  const position = planet
    ? clampSpringArm(head, desired, planet.worldPos, (dir) => planet.getHeightAtDirection(dir), () => false, 0.25, planet.radius)
    : desired
  const horizon = planet ? radialUp(ship.worldPos, planet.worldPos) : ship.worldRot.rotate(new Vec3(0, 1, 0))
  const look = head.sub(position)
  return { position, rotation: lookRotation(horizon, look.lengthSq() > 1e-8 ? look : ship.worldRot.rotate(new Vec3(0, 0, -1))) }
}

function altitudeOf(point: Vec3, planet: CelestialBody | null): number | null {
  if (!planet) return null
  const offset = point.sub(planet.worldPos)
  const distance = offset.length()
  if (distance === 0) return null
  return distance - planet.getHeightAtDirection(offset.scale(1 / distance))
}

function bayAabb(bay: SpaceContainer) {
  const corners: Vec3[] = []
  const half = bay.halfExtents
  for (const x of [-half.x, half.x]) {
    for (const y of [-half.y, half.y]) {
      for (const z of [-half.z, half.z]) corners.push(bay.worldPos.add(bay.worldRot.rotate(new Vec3(x, y, z))))
    }
  }
  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity
  for (const corner of corners) {
    minX = Math.min(minX, corner.x)
    minY = Math.min(minY, corner.y)
    minZ = Math.min(minZ, corner.z)
    maxX = Math.max(maxX, corner.x)
    maxY = Math.max(maxY, corner.y)
    maxZ = Math.max(maxZ, corner.z)
  }
  return { minX, minY, minZ, maxX, maxY, maxZ }
}

function ejectFromBay(
  position: Vec3,
  velocity: Vec3,
  rotation: Quat,
  bay: SpaceContainer,
): { position: Vec3; velocity: Vec3; blocked: boolean } {
  let next = position
  let speed = velocity
  let blocked = false
  for (let pass = 0; pass < 8; pass++) {
    const pushed = pushVehicleCorners(
      next,
      rotation,
      CORNERS,
      1,
      shellCell,
      (point) => bay.worldRot.clone().invert().rotate(point.sub(bay.worldPos)),
      (local) => bay.worldPos.add(bay.worldRot.rotate(local)),
      bayAabb(bay),
    )
    if (!pushed.pushed) break
    blocked = true
    next = pushed.position
    if (pushed.clearVelocity) speed = new Vec3()
  }
  return { position: next, velocity: speed, blocked }
}

function shellCell(x: number, y: number, z: number): boolean {
  if (x < -8 || x > 7 || y < -4 || y > 3 || z < -12 || z > 11) return false
  const face = x === -8 || x === 7 || y === -4 || y === 3 || z === -12 || z === 11
  const door = x === -8 && z >= -3 && z <= 3 && y >= -1 && y <= 2
  return face && !door
}

function coarseShell(body: CelestialBody): Mesh {
  const shell = buildVoxelShell({
    radius: body.radius,
    cameraLocal: new Vec3(0, 0, body.radius * 40),
    sample: (dir) => body.surfaceSample(dir),
  })
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  for (const part of shell.parts) {
    const base = positions.length / 3
    for (const value of part.positions) positions.push(value)
    for (const value of part.normals) normals.push(value)
    for (const value of part.colors) colors.push(value)
    for (const index of part.indices) indices.push(index + base)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1))
  const mesh = new Mesh(
    geometry,
    new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: DoubleSide }),
  )
  mesh.frustumCulled = false
  return mesh
}

function disposeMesh(mesh: Mesh): void {
  mesh.geometry.dispose()
  const material = mesh.material
  if (!Array.isArray(material)) material.dispose()
}
