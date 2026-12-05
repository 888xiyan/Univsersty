import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three'
import { commitWorldPose } from '../../core/container/Reparenting'
import { SpaceContainer } from '../../core/container/SpaceContainer'
import { updateTransforms } from '../../core/container/TransformTree'
import { DEFAULT_GLOBAL_SEED } from '../../core/hash/sectorSeed'
import { Vec3 } from '../../core/math64'
import { banner, mountDemo } from '../../demos/shared/mount'
import { fmt } from '../../demos/shared/format'
import { PointerInput } from '../../demos/shared/input'
import { startLoop } from '../../demos/shared/loop'
import { createView } from '../../demos/shared/view'
import { clampChaseYaw, driveCameraLocal, orbitChaseOffset } from '../../game/camera/drive'
import { HorizonIndicator } from '../../game/hud/HorizonIndicator'
import { readHorizonVisible, writeHorizonVisible } from '../../game/hud/attitude'
import { lookRotation } from '../../game/camera/look'
import { boxProbes } from '../../physics/ContactProbes'
import { FLIGHT_GRAVITY, stepFlight, type FlightState } from '../../physics/FlightBody'
import { CelestialRenderer } from '../../render/CelestialRenderer'
import { clampSpringArm } from '../../world/entity/SpringArm'
import { radialUp } from '../../world/entity/Walker'
import { CelestialBody } from '../../world/celestial/CelestialBody'
import { sampleNoiseFields } from '../../world/universe/NoiseFields'
import { describeSector, sectorOrigin } from '../../world/universe/SectorGenerator'

const PROBES = boxProbes(new Vec3(1.5, 0.8, 3))

/** 选中的星区变成一颗白膜调试星，探针着陆。 */
export function startSectorScene(): () => void {
  const picked = readSector()
  if (!picked) {
    window.location.replace('/scene/starmap')
    return () => {}
  }
  if (picked.sx === 0 && picked.sy === 0 && picked.sz === 0) {
    window.location.replace('/scene/sol')
    return () => {}
  }
  const spec = describeSector(picked.sx, picked.sy, picked.sz)
  const field = sampleNoiseFields(picked.sx, picked.sy, picked.sz, DEFAULT_GLOBAL_SEED)
  const mount = mountDemo(spec.name)
  const view = createView(mount.canvas)
  view.camera.far = 200_000
  view.camera.near = 0.15
  view.camera.updateProjectionMatrix()
  const input = new PointerInput(mount.canvas)
  const stage = mount.canvas.parentElement
  if (!stage) throw new Error('缺少舞台')
  let showHorizon = readHorizonVisible(localStorage)
  const horizon = new HorizonIndicator(stage, showHorizon)
  const renderer = new CelestialRenderer(view.scene, { wireframe: false, gridRes: 5, maxDepth: 5 })
  const universe = new SpaceContainer('宇宙')
  universe.infinite = true
  const body = new CelestialBody({
    name: spec.name,
    radius: spec.radius,
    heightScale: Math.max(80, spec.radius * 0.035),
    seed: spec.planetSeed,
    bodyKind: 'NATURAL',
  })
  body.localPos.copy(sectorOrigin(picked.sx, picked.sy, picked.sz))
  universe.addChild(body)
  const ship = new SpaceContainer('侦查艇')
  body.addChild(ship)
  const shipMesh = new Mesh(new BoxGeometry(3, 1.6, 6), new MeshBasicMaterial({ color: 0xd8dde6 }))
  shipMesh.frustumCulled = false
  view.scene.add(shipMesh)
  const back = document.createElement('a')
  back.className = 'starmap-back'
  back.href = '/scene/starmap'
  back.textContent = '返回星图'
  mount.canvas.parentElement?.append(back)

  updateTransforms(universe)
  const up = new Vec3(0, 0, 1)
  ship.worldPos.copy(body.worldPos).addMut(up.scale(body.getHeightAtDirection(up) + 36))
  ship.worldRot.copy(lookRotation(up, new Vec3(0, 1, 0)))
  commitWorldPose(ship)
  updateTransforms(universe)
  let shield = 100
  let grounded = false
  let log = ''
  let chaseYaw = 0

  const stop = startLoop((dt) => {
    if (input.consumePress('KeyF')) renderer.setWireframe(!renderer.wireframe)
    if (input.consumePress('KeyH')) {
      showHorizon = !showHorizon
      writeHorizonVisible(localStorage, showHorizon)
      horizon.setVisible(showHorizon)
    }
    updateTransforms(universe)
    const pointer = input.consumeLook()
    chaseYaw = clampChaseYaw(chaseYaw + pointer.x * 0.0022)
    const thrust = input.down('KeyW') ? 1 : input.down('KeyS') ? -1 : 0
    const pitch = (input.down('KeyQ') ? 1 : 0) - (input.down('KeyE') ? 1 : 0)
    const yaw = (input.down('KeyA') ? 1 : 0) - (input.down('KeyD') ? 1 : 0)
    const flight = readFlight(ship, shield)
    const stepped = stepFlight(
      flight,
      { thrust, pitch: pitch * 0.9, yaw: yaw * 0.9, roll: 0 },
      dt,
      { planetPos: body.worldPos, heightAt: (dir) => body.getHeightAtDirection(dir), gravity: FLIGHT_GRAVITY, surfaceRadius: body.radius },
      PROBES,
    )
    ship.worldPos.copy(stepped.position)
    ship.worldVel.copy(stepped.velocity)
    ship.worldRot.copy(stepped.rotation)
    shield = stepped.shield
    grounded = stepped.grounded
    if (stepped.log) log = stepped.log
    commitWorldPose(ship)

    const head = ship.worldPos.add(ship.worldRot.rotate(new Vec3(0, 1.2, -0.4)))
    const arm = orbitChaseOffset(driveCameraLocal(1.6, 6, thrust), chaseYaw)
    const desired = ship.worldPos.add(ship.worldRot.rotate(arm))
    const cameraPos = clampSpringArm(head, desired, body.worldPos, (dir) => body.getHeightAtDirection(dir), () => false, 0.25, body.radius)
    const look = head.sub(cameraPos)
    const zenith = radialUp(ship.worldPos, body.worldPos)
    const cameraRot = lookRotation(zenith, look.lengthSq() > 1e-8 ? look : ship.worldRot.rotate(new Vec3(0, 0, -1)))
    view.floating.setCamera(cameraPos, cameraRot)
    view.floating.pinCamera(view.camera)
    view.stars.update(cameraRot)
    view.updateSun(cameraRot)
    const stats = renderer.update(body, cameraPos, view.floating)
    view.floating.sync(shipMesh, ship.worldPos, ship.worldRot)
    const altitude = altitudeOf(ship.worldPos, body)
    mount.setHud(
      [
        banner(),
        'Alpha-5 · 调试星',
        `Sector (${picked.sx}, ${picked.sy}, ${picked.sz}) · ${spec.name}`,
        `sectorSeed ${spec.sectorSeed.toString(16).padStart(8, '0')} · 半径 ${fmt(spec.radius, 0)} m`,
        `T ${field.t.toFixed(3)} · M ${field.m.toFixed(3)} · D ${field.d.toFixed(3)}`,
        `海拔 ${fmt(altitude, 1)} m · ${grounded ? '贴地' : '飞行'} · 护盾 ${shield.toFixed(0)} · ${stats.voxelStage ?? '体素'}`,
        `W 前进 S 后退 · A/D 转向 · 鼠标左右看 · Q/E 俯仰 · H 水平仪${showHorizon ? '开' : '关'} · 松手后会落回地表`,
        `叶子 ${stats.leaves}`,
        log || '这颗星由星区种子决定，再来一次还是同一颗',
      ].join('\n'),
    )
    horizon.update(ship.worldRot, radialUp(ship.worldPos, body.worldPos))
    view.renderer.render(view.scene, view.camera)
  })

  return () => {
    stop()
    horizon.dispose()
    input.dispose()
    renderer.dispose()
    shipMesh.geometry.dispose()
    const material = shipMesh.material
    if (!Array.isArray(material)) material.dispose()
    back.remove()
    view.dispose()
    mount.dispose()
  }
}

function readSector(): { sx: number; sy: number; sz: number } | null {
  const params = new URLSearchParams(window.location.search)
  const sx = Number(params.get('sx'))
  const sy = Number(params.get('sy'))
  const sz = Number(params.get('sz'))
  if (![sx, sy, sz].every((value) => Number.isInteger(value))) return null
  return { sx, sy, sz }
}

function readFlight(ship: SpaceContainer, shield: number): FlightState {
  return {
    position: ship.worldPos.clone(),
    velocity: ship.worldVel.clone(),
    rotation: ship.worldRot.clone(),
    shield,
  }
}

function altitudeOf(point: Vec3, body: CelestialBody): number {
  const offset = point.sub(body.worldPos)
  const distance = offset.length() || 1
  return distance - body.getHeightAtDirection(offset.scale(1 / distance))
}
