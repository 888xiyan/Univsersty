import { Mesh, MeshBasicMaterial, SphereGeometry } from 'three'
import { Quat, Vec3 } from '../../core/math64'
import { CelestialBody } from '../../world/celestial/CelestialBody'
import { representationStage } from '../../world/celestial/RepresentationLOD'
import { createAtmosphereShell, setAtmosphereSide } from '../../render/AtmosphereShell'
import { CelestialRenderer } from '../../render/CelestialRenderer'
import { banner } from '../shared/mount'
import { fmt, fmtVec } from '../shared/format'
import { PointerInput } from '../shared/input'
import { startLoop } from '../shared/loop'
import { mountDemo } from '../shared/mount'
import { createView } from '../shared/view'

export interface PlanetDemoOptions {
  title: string
  stageLabel: string
  wireframe: boolean
  atmosphere: boolean
  clampToGround: boolean
  shell?: 'voxel' | 'quadtree'
}

const PLANET_OFFSET = new Vec3(1e8, 0, 0)

export function startPlanetDemo(options: PlanetDemoOptions): () => void {
  const mount = mountDemo(options.title)
  const view = createView(mount.canvas)
  const input = new PointerInput(mount.canvas)
  const body = new CelestialBody({
    name: '试验星',
    radius: 8_000,
    heightScale: 460,
    seed: 20261204,
    bodyKind: 'NATURAL',
  })
  body.localPos.copy(PLANET_OFFSET)
  body.worldPos.copy(PLANET_OFFSET)

  const renderer = new CelestialRenderer(view.scene, {
    wireframe: options.wireframe,
    gridRes: 8,
    maxDepth: 8,
    shell: options.shell ?? 'voxel',
  })
  const shellRadius = body.radius + body.heightScale * 1.35
  const shell = options.atmosphere ? createAtmosphereShell(shellRadius) : null
  if (shell) view.scene.add(shell)

  const contact = options.clampToGround
    ? new Mesh(new SphereGeometry(18, 12, 8), new MeshBasicMaterial({ color: 0xffe08a }))
    : null
  if (contact) view.scene.add(contact)

  const cameraPos = new Vec3().copy(PLANET_OFFSET).addMut(new Vec3(0, 0, body.radius * 4.6))
  const cameraRot = new Quat()
  let yaw = 0
  let pitch = 0
  let autoDive = false
  const identity = Quat.identity()
  const radial = new Vec3()

  const stop = startLoop((dt) => {
    const look = input.consumeLook()
    yaw -= look.x * 0.0022
    pitch = clamp(pitch - look.y * 0.0022, -1.3, 1.3)
    cameraRot.copy(Quat.fromAxisAngle(new Vec3(0, 1, 0), yaw)).multiply(Quat.fromAxisAngle(new Vec3(1, 0, 0), pitch))

    if (input.consumePress('KeyF')) renderer.setWireframe(!renderer.wireframe)
    if (options.clampToGround && input.consumePress('KeyG')) autoDive = !autoDive
    if (input.consumePress('KeyR')) {
      cameraPos.copy(PLANET_OFFSET).addMut(new Vec3(0, 0, body.radius * 4.6))
      yaw = 0
      pitch = 0
      autoDive = false
    }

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
    const cruise = clamp(moveAltitude * 0.5, 22, 4_500)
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
    if (options.clampToGround && distance <= landedHeight + 3) {
      cameraPos.copy(body.worldPos).addMut(radial.scale(landedHeight + 3))
      autoDive = false
    }

    view.floating.setCamera(cameraPos, cameraRot)
    view.floating.pinCamera(view.camera)
    view.stars.update(cameraRot)
    view.updateSun(cameraRot)
    const stats = renderer.update(body, cameraPos, view.floating)

    const finalOffset = cameraPos.sub(body.worldPos)
    const finalDistance = finalOffset.length() || 1
    const finalDir = finalOffset.scale(1 / finalDistance)
    const finalHeight = body.getHeightAtDirection(finalDir)
    const finalAltitude = finalDistance - finalHeight
    const stage = representationStage(finalDistance, body.radius)

    if (shell) {
      view.floating.sync(shell, body.worldPos, identity)
      setAtmosphereSide(shell, finalDistance < shellRadius)
    }
    if (contact) {
      const show = finalAltitude > 40
      contact.visible = show
      if (show) {
        const point = body.worldPos.clone().addMut(finalDir.scale(finalHeight))
        view.floating.sync(contact, point, identity)
      }
    }

    mount.setHud(
      [
        banner(),
        options.stageLabel,
        `天体 ${body.name} · ${body.bodyKind} · ${body.scaleClass} · 半径 ${fmt(body.radius, 0)} m`,
        '点击锁定鼠标 · WASD 飞行 · 空格/Ctrl 升降 · Shift 加速 · F 线框 · R 重置',
        options.clampToGround ? 'G 自动俯冲。贴近地表时用 getHeightAtDirection 把相机托在地面上' : '飞近看网格分裂，飞远看合并。裙边盖住块与块的接缝',
        options.shell === 'quadtree'
          ? `阶段函数 ${stage}（线框演示仍用四叉树）`
          : `体素 ${stats.voxelStage ?? '—'} · 水平块 ${fmt(stats.blockSize, 0)} m`,
        `海拔 ${fmt(finalAltitude, 1)} m · 高度函数 ${fmt(finalHeight, 1)} m`,
        `叶子 ${stats.leaves} · 待生成 ${stats.pending} · 最深 ${stats.maxDepth} · 缓存 ${stats.cached}`,
        `相机全局 ${fmtVec(cameraPos, 1)}`,
        `Three.js 相机 (${view.camera.position.x.toFixed(3)}, ${view.camera.position.y.toFixed(3)}, ${view.camera.position.z.toFixed(3)})`,
        renderer.wireframe ? '线框按细分深度上色' : '实体颜色来自同一套宏观噪声',
      ].join('\n'),
    )
    view.renderer.render(view.scene, view.camera)
  })

  return () => {
    stop()
    input.dispose()
    renderer.dispose()
    if (shell) {
      shell.geometry.dispose()
      const material = shell.material
      if (!Array.isArray(material)) material.dispose()
    }
    if (contact) {
      contact.geometry.dispose()
      const material = contact.material
      if (!Array.isArray(material)) material.dispose()
    }
    view.dispose()
    mount.dispose()
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
