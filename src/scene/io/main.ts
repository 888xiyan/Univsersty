import { BoxGeometry, CapsuleGeometry, Mesh, MeshBasicMaterial } from 'three'
import { updateTransforms } from '../../core/container/TransformTree'
import { Quat, Vec3 } from '../../core/math64'
import { CelestialRenderer } from '../../render/CelestialRenderer'
import { createWhiteboxMesh } from '../../render/WhiteboxMesh'
import { CelestialBody } from '../../world/celestial/CelestialBody'
import { representationStage } from '../../world/celestial/RepresentationLOD'
import { IO_DEFAULTS, createIoBody } from '../../world/io/createIo'
import { generateOre, type OreDeposit } from '../../world/io/ores'
import { outlineBlocks, outlineBounds, parseBlueprint, type Blueprint } from '../../voxel/Blueprint'
import { MOTHERSHIP_BLUEPRINT, SCOUT_BLUEPRINT } from '../../voxel/blueprints/ioShips'
import { createView } from '../../demos/shared/view'
import { banner, mountDemo } from '../../demos/shared/mount'
import { fmt, fmtVec } from '../../demos/shared/format'
import { PointerInput } from '../../demos/shared/input'
import { startLoop } from '../../demos/shared/loop'
import { orientationFromUpForward } from '../../demos/shared/orientation'
import { IoBuilding } from './building'

const PLANET_OFFSET = new Vec3(1e8, 0, 0)
const LANDING = new Vec3(0, 0, 1)

interface ShipAnchor {
  body: CelestialBody
  mesh: Mesh
  direction: Vec3
  halfY: number
  hover: number
  blueprint: Blueprint
}

interface OreAnchor {
  mesh: Mesh
  deposit: OreDeposit
  direction: Vec3
  world: Vec3
}

export function startIoScene(): () => void {
  const mount = mountDemo('木卫一')
  const view = createView(mount.canvas)
  const input = new PointerInput(mount.canvas)
  const body = createIoBody()
  body.localPos.copy(PLANET_OFFSET)

  const renderer = new CelestialRenderer(view.scene, { wireframe: false, gridRes: 6, maxDepth: 6 })
  const ships = [
    spawnShip(view.scene, body, '坠毁母舰', MOTHERSHIP_BLUEPRINT, LANDING.clone(), 1.4),
    spawnShip(view.scene, body, '侦查艇', SCOUT_BLUEPRINT, offsetFlat(LANDING, -0.008, 0.001), 1.2),
  ]
  let ores = spawnOres(ships[0]!.mesh, body.seed, 0)
  const building = new IoBuilding(view.scene, body.seed, localStorage)
  const capsule = new Mesh(new CapsuleGeometry(0.35, 1.1, 4, 8), new MeshBasicMaterial({ color: 0xd8dde6 }))
  capsule.frustumCulled = false
  capsule.visible = false
  capsule.raycast = () => {}
  view.scene.add(capsule)
  let firstPerson = true
  const panel = mountPanel(mount, body, () => {
    body.boundingRadius = body.radius + body.heightScale
    renderer.invalidate()
    building.syncSeed(body.seed)
    replaceOres()
  })
  const scan = document.createElement('div')
  scan.className = 'scan'
  mount.canvas.parentElement?.append(scan)

  const cameraPos = new Vec3().copy(PLANET_OFFSET).addMut(new Vec3(0, 0, body.radius * 4.4))
  const cameraRot = new Quat()
  let yaw = 0
  let pitch = 0
  let autoDive = false
  let frameOnLanding = false
  const radial = new Vec3()
  const rotated = new Vec3()
  placeShips(body, ships)

  const replaceOres = () => {
    for (const ore of ores) {
      ore.mesh.removeFromParent()
      ore.mesh.geometry.dispose()
      const material = ore.mesh.material
      if (!Array.isArray(material)) material.dispose()
    }
    ores = spawnOres(ships[0]!.mesh, body.seed, 0)
  }

  const stop = startLoop((dt) => {
    placeShips(body, ships)
    const look = input.consumeLook()
    yaw -= look.x * 0.0022
    pitch = clamp(pitch - look.y * 0.0022, -1.35, 1.2)
    if (input.consumePress('KeyF')) renderer.setWireframe(!renderer.wireframe)
    if (input.consumePress('KeyG')) {
      autoDive = !autoDive
      frameOnLanding = autoDive
    }
    if (input.consumePress('KeyR')) {
      cameraPos.copy(PLANET_OFFSET).addMut(new Vec3(0, 0, body.radius * 4.4))
      yaw = 0
      pitch = 0
      autoDive = false
      frameOnLanding = false
    }

    cameraRot.copy(Quat.fromAxisAngle(new Vec3(0, 1, 0), yaw)).multiply(Quat.fromAxisAngle(new Vec3(1, 0, 0), pitch))
    radial.copy(cameraPos).subMut(body.worldPos)
    let distance = radial.length()
    if (distance === 0) radial.set(0, 0, 1)
    else radial.scaleMut(1 / distance)
    const surface = body.getHeightAtDirection(radial)
    const altitude = distance - surface

    if (autoDive && altitude > 3) {
      const dive = clamp(altitude * 0.55, 40, 2_800) * dt
      const step = Math.min(dive, altitude - 3)
      cameraPos.addMut(radial.scale(-step))
    }

    const moveAltitude = Math.max(0, altitude)
    const cruise = clamp(moveAltitude * 0.45, 18, 4_000)
    const speed = cruise * (input.down('ShiftLeft') || input.down('ShiftRight') ? 3 : 1) * dt
    const forward = cameraRot.rotate(new Vec3(0, 0, -1))
    const right = cameraRot.rotate(new Vec3(1, 0, 0))
    const up = cameraRot.rotate(new Vec3(0, 1, 0))
    const move = new Vec3()
    if (input.down('KeyW')) move.addMut(forward)
    if (input.down('KeyS')) move.subMut(forward)
    if (input.down('KeyD')) move.addMut(right)
    if (input.down('KeyA')) move.subMut(right)
    if (input.down('Space')) move.addMut(up)
    if (input.down('ControlLeft') || input.down('KeyQ')) move.subMut(up)
    if (move.lengthSq() > 0 && !autoDive) cameraPos.addMut(move.normalizeMut().scaleMut(speed))

    radial.copy(cameraPos).subMut(body.worldPos)
    distance = radial.length()
    if (distance > 0) radial.scaleMut(1 / distance)
    const landedHeight = body.getHeightAtDirection(radial)
    if (distance <= landedHeight + 3) {
      cameraPos.copy(body.worldPos).addMut(radial.scale(landedHeight + 3))
      autoDive = false
      if (frameOnLanding) {
        frameOnLanding = false
        const framed = frameBesideWreck(body, ships[0]!)
        cameraPos.copy(framed.position)
        yaw = framed.yaw
        pitch = framed.pitch
        cameraRot
          .copy(Quat.fromAxisAngle(new Vec3(0, 1, 0), yaw))
          .multiply(Quat.fromAxisAngle(new Vec3(1, 0, 0), pitch))
      }
    }

    view.floating.setCamera(cameraPos, cameraRot)
    view.floating.pinCamera(view.camera)
    view.stars.update(cameraRot)
    view.updateSun(cameraRot)
    const stats = renderer.update(body, cameraPos, view.floating)

    for (const ship of ships) view.floating.sync(ship.mesh, ship.body.worldPos, ship.body.worldRot)
    const mothership = ships[0]!
    const shipRotInv = mothership.body.worldRot.invert()
    let nearest = 0
    let nearestDistance = Infinity
    for (let i = 0; i < ores.length; i++) {
      const ore = ores[i]!
      const height = body.getHeightAtDirection(ore.direction)
      const local = ore.direction.clone().normalize().scaleMut(height + 8)
      body.worldRot.rotateInto(local, rotated)
      ore.world.copy(body.worldPos).addMut(rotated)
      const delta = ore.world.sub(mothership.body.worldPos)
      shipRotInv.rotateInto(delta, rotated)
      ore.mesh.position.set(rotated.x, rotated.y, rotated.z)
      const away = ore.world.distance(cameraPos)
      if (away < nearestDistance) {
        nearestDistance = away
        nearest = i
      }
    }
    mothership.mesh.updateMatrixWorld(true)

    if (input.consumePress('KeyB')) building.toggle()
    if (input.consumePress('Digit1')) building.select(1)
    if (input.consumePress('Digit2')) building.select(2)
    if (input.consumePress('Digit3')) building.select(3)
    if (input.consumePress('KeyC')) {
      firstPerson = !firstPerson
      capsule.visible = !firstPerson
    }
    const placeClick = input.consumeClick(0)
    const removeClick = input.consumeClick(2)
    if (building.enabled && placeClick) building.place(view.camera, cameraPos, cameraRot, body.worldPos)
    if (building.enabled && removeClick) building.remove(view.camera, cameraPos, cameraRot)
    building.aim(view.camera, cameraPos, cameraRot, body.worldPos)
    building.sync(view.floating)
    if (!firstPerson) {
      capsule.position.set(0, -0.2, -3.4)
      capsule.quaternion.identity()
      capsule.updateMatrix()
    }

    const finalOffset = cameraPos.sub(body.worldPos)
    const finalDistance = finalOffset.length() || 1
    const finalDir = finalOffset.scale(1 / finalDistance)
    const finalHeight = body.getHeightAtDirection(finalDir)
    const finalAltitude = finalDistance - finalHeight
    const stage = representationStage(finalDistance, body.radius)
    const near = ores[nearest]
    mount.setHud(
      [
        banner(),
        'Alpha-2 · 木卫一建造',
        `天体 ${body.name} · ${body.bodyKind} · ${body.scaleClass} · 半径 ${fmt(body.radius, 0)} m（白膜缩比）`,
        'G 俯冲并在着陆后对准残骸 · WASD 飞行 · F 线框 · R 回到高空',
        building.hud(),
        `阶段函数 ${stage}（仍只画 S2 连续壳）`,
        `海拔 ${fmt(finalAltitude, 1)} m · 高度函数 ${fmt(finalHeight, 1)} m · ioSeed ${body.seed}`,
        `叶子 ${stats.leaves} · 待生成 ${stats.pending} · 最深 ${stats.maxDepth}`,
        `相机全局 ${fmtVec(cameraPos, 1)}`,
        `Three.js 相机 (${view.camera.position.x.toFixed(3)}, ${view.camera.position.y.toFixed(3)}, ${view.camera.position.z.toFixed(3)})`,
        `残骸 ${ships.map((ship) => `${ship.body.name} ${ship.blueprint.scaleClass}`).join(' · ')}`,
        near ? `最近矿石 ${near.deposit.name} · ${fmt(nearestDistance, 0)} m` : '最近矿石 —',
        '舱门是顶面矩形缺口，碰撞以后再补',
      ].join('\n'),
    )
    renderScan(scan, ores, nearest, nearestDistance)
    view.renderer.render(view.scene, view.camera)
  })

  return () => {
    stop()
    input.dispose()
    renderer.dispose()
    building.dispose()
    capsule.geometry.dispose()
    const capsuleMaterial = capsule.material
    if (!Array.isArray(capsuleMaterial)) capsuleMaterial.dispose()
    panel.remove()
    scan.remove()
    for (const ship of ships) disposeMesh(ship.mesh)
    for (const ore of ores) disposeMesh(ore.mesh)
    view.dispose()
    mount.dispose()
  }
}

function spawnShip(
  scene: ReturnType<typeof createView>['scene'],
  planet: CelestialBody,
  name: string,
  source: unknown,
  direction: Vec3,
  hover: number,
): ShipAnchor {
  const blueprint = parseBlueprint(source)
  const blocks = outlineBlocks(blueprint.rootBox)
  const bounds = outlineBounds(blocks)
  const halfX = (bounds.max[0] - bounds.min[0]) / 2
  const halfY = (bounds.max[1] - bounds.min[1]) / 2
  const halfZ = (bounds.max[2] - bounds.min[2]) / 2
  const ship = new CelestialBody({
    name,
    radius: Math.max(halfX, halfY, halfZ, 1),
    heightScale: 0,
    seed: blueprint.seed,
    bodyKind: 'ARTIFICIAL',
  })
  ship.shape = 'box'
  ship.halfExtents.set(halfX, halfY, halfZ)
  ship.boundingRadius = Math.hypot(halfX, halfY, halfZ)
  planet.addChild(ship)
  const mesh = createWhiteboxMesh(blocks, 1)
  mesh.userData.kind = 'ship'
  scene.add(mesh)
  return { body: ship, mesh, direction, halfY, hover, blueprint }
}

function spawnOres(parent: Mesh, seed: number, layer: number): OreAnchor[] {
  return generateOre(seed, layer).map((deposit) => {
    const mesh = new Mesh(
      new BoxGeometry(6, 6, 6),
      new MeshBasicMaterial({ color: packColor(deposit.color) }),
    )
    mesh.frustumCulled = false
    parent.add(mesh)
    return {
      mesh,
      deposit,
      direction: new Vec3(deposit.direction[0], deposit.direction[1], deposit.direction[2]),
      world: new Vec3(),
    }
  })
}

function placeShips(planet: CelestialBody, ships: readonly ShipAnchor[]): void {
  for (const ship of ships) {
    const up = ship.direction.clone().normalize()
    const height = planet.getHeightAtDirection(up)
    ship.body.localPos.copy(up.scale(height + ship.hover + ship.halfY))
    ship.body.localRot.copy(orientationFromUpForward(up, new Vec3(0, 1, 0), Quat.identity()))
  }
  updateTransforms(planet)
}

function frameBesideWreck(planet: CelestialBody, ship: ShipAnchor): { position: Vec3; yaw: number; pitch: number } {
  placeShips(planet, [ship])
  const eye = ship.body.worldPos
    .clone()
    .addMut(new Vec3(0, 0, 18))
    .addMut(new Vec3(-30, 6, 0))
  const look = ship.body.worldPos.clone().subMut(eye)
  const angles = yawPitchFromForward(look)
  return { position: eye, yaw: angles.yaw, pitch: angles.pitch }
}

function mountPanel(mount: { canvas: HTMLCanvasElement }, body: CelestialBody, onChange: () => void): HTMLElement {
  const panel = document.createElement('form')
  panel.className = 'debug-panel'
  panel.innerHTML = `
    <h2>地形参数</h2>
    <label>ioSeed <output data-for="seed"></output><input name="seed" type="number" step="1" /></label>
    <label>大陆频率 <output data-for="continent"></output><input name="continent" type="range" min="0.4" max="4" step="0.05" /></label>
    <label>火山频率 <output data-for="volcano"></output><input name="volcano" type="range" min="3" max="28" step="0.1" /></label>
    <label>火山混合 <output data-for="mix"></output><input name="mix" type="range" min="0" max="1.6" step="0.05" /></label>
    <label>高度幅度 <output data-for="height"></output><input name="height" type="range" min="40" max="900" step="10" /></label>
    <button type="button" data-reset>恢复默认</button>
  `
  const seed = panel.querySelector<HTMLInputElement>('input[name="seed"]')!
  const continent = panel.querySelector<HTMLInputElement>('input[name="continent"]')!
  const volcano = panel.querySelector<HTMLInputElement>('input[name="volcano"]')!
  const mix = panel.querySelector<HTMLInputElement>('input[name="mix"]')!
  const height = panel.querySelector<HTMLInputElement>('input[name="height"]')!
  const outputs = new Map<string, HTMLOutputElement>()
  panel.querySelectorAll('output').forEach((node) => outputs.set(node.dataset.for ?? '', node))

  const writeInputs = () => {
    seed.value = String(body.seed)
    continent.value = String(body.continentFrequency)
    volcano.value = String(body.volcanoFrequency)
    mix.value = String(body.volcanoMix)
    height.value = String(body.heightScale)
    outputs.get('seed')!.textContent = String(body.seed)
    outputs.get('continent')!.textContent = body.continentFrequency.toFixed(2)
    outputs.get('volcano')!.textContent = body.volcanoFrequency.toFixed(1)
    outputs.get('mix')!.textContent = body.volcanoMix.toFixed(2)
    outputs.get('height')!.textContent = `${Math.round(body.heightScale)} m`
  }
  writeInputs()

  let timer = 0
  const schedule = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      body.seed = Number(seed.value) || IO_DEFAULTS.seed
      body.continentFrequency = Number(continent.value)
      body.volcanoFrequency = Number(volcano.value)
      body.volcanoMix = Number(mix.value)
      body.setHeightScale(Number(height.value))
      writeInputs()
      onChange()
    }, 140)
  }
  panel.addEventListener('input', schedule)
  panel.querySelector('[data-reset]')?.addEventListener('click', () => {
    body.seed = IO_DEFAULTS.seed
    body.continentFrequency = IO_DEFAULTS.continentFrequency
    body.volcanoFrequency = IO_DEFAULTS.volcanoFrequency
    body.volcanoMix = IO_DEFAULTS.volcanoMix
    body.setHeightScale(IO_DEFAULTS.heightScale)
    writeInputs()
    onChange()
  })
  mount.canvas.parentElement?.append(panel)
  return panel
}

function renderScan(scan: HTMLElement, ores: readonly OreAnchor[], nearest: number, nearestDistance: number): void {
  scan.replaceChildren()
  const title = document.createElement('div')
  title.textContent = nearestDistance < 160 ? '扫描命中' : '扫描目录'
  scan.append(title)
  ores.forEach((ore, index) => {
    const row = document.createElement('div')
    if (index === nearest && nearestDistance < 160) row.className = 'active'
    const swatch = document.createElement('i')
    swatch.style.background = cssColor(ore.deposit.color)
    const label = document.createElement('span')
    label.textContent = `${ore.deposit.name} ${cssColor(ore.deposit.color)}`
    row.append(swatch, label)
    scan.append(row)
  })
}

function yawPitchFromForward(forward: Vec3): { yaw: number; pitch: number } {
  const len = forward.length() || 1
  const fx = forward.x / len
  const fy = forward.y / len
  const fz = forward.z / len
  const pitch = Math.asin(Math.min(1, Math.max(-1, fy)))
  const cos = Math.cos(pitch)
  if (Math.abs(cos) < 1e-4) return { yaw: 0, pitch }
  return { yaw: Math.atan2(-fx / cos, -fz / cos), pitch }
}

function offsetFlat(base: Vec3, east: number, north: number): Vec3 {
  const up = base.normalize()
  const ref = Math.abs(up.y) > 0.9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)
  const eastAxis = up.cross(ref).normalize()
  const northAxis = eastAxis.cross(up).normalize()
  return up.add(eastAxis.scale(east)).add(northAxis.scale(north)).normalize()
}

function packColor(color: [number, number, number]): number {
  return (Math.round(color[0] * 255) << 16) + (Math.round(color[1] * 255) << 8) + Math.round(color[2] * 255)
}

function cssColor(color: [number, number, number]): string {
  const channel = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255).toString(16).padStart(2, '0')
  return `#${channel(color[0])}${channel(color[1])}${channel(color[2])}`
}

function disposeMesh(mesh: Mesh): void {
  mesh.geometry.dispose()
  const material = mesh.material
  if (!Array.isArray(material)) material.dispose()
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
