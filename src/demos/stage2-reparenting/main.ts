import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
} from 'three'
import { GRAVITY_PLANAR, GRAVITY_ZERO } from '../../core/container/GravityModel'
import { gravityUp, desiredParent, reparent } from '../../core/container/Reparenting'
import { SpaceContainer } from '../../core/container/SpaceContainer'
import { updateTransforms } from '../../core/container/TransformTree'
import { Quat, Vec3 } from '../../core/math64'
import { cameraRelativePosition } from '../../core/floating-origin/relative'
import { banner } from '../shared/mount'
import { fmt, fmtVec } from '../shared/format'
import { PointerInput } from '../shared/input'
import { startLoop } from '../shared/loop'
import { mountDemo } from '../shared/mount'
import { orientationFromUpForward } from '../shared/orientation'
import { createView } from '../shared/view'

const ORBIT_RADIUS = 150
const ORBIT_OMEGA = 0.16
const ROLL_RATE = 0.35
const WALK_SPEED = 7
const THRUST = 18
const TRAIL = 40

export function startStage2(): () => void {
  const mount = mountDemo('Stage 2 嵌套容器')
  const view = createView(mount.canvas)
  const input = new PointerInput(mount.canvas)

  const universe = new SpaceContainer('宇宙')
  universe.infinite = true
  universe.gravity = GRAVITY_ZERO

  const ship = new SpaceContainer('飞船')
  ship.shape = 'box'
  ship.halfExtents.set(10, 4, 16)
  ship.boundingRadius = ship.halfExtents.length()
  ship.gravity = GRAVITY_PLANAR
  ship.localAngVel.set(0, 0, ROLL_RATE)
  universe.addChild(ship)

  const player = new SpaceContainer('乘员')
  player.boundingRadius = 0.5
  ship.addChild(player)
  player.localPos.set(0, -ship.halfExtents.y, 2)

  const shipMesh = new Mesh(
    new BoxGeometry(ship.halfExtents.x * 2, ship.halfExtents.y * 2, ship.halfExtents.z * 2),
    new MeshBasicMaterial({ color: 0x8fd0ff, wireframe: true }),
  )
  const floor = new Mesh(
    new PlaneGeometry(ship.halfExtents.x * 2, ship.halfExtents.z * 2, 8, 12),
    new MeshBasicMaterial({ color: 0x31556d, wireframe: true }),
  )
  floor.geometry.rotateX(-Math.PI / 2)
  const nose = new Mesh(
    new BoxGeometry(2.2, 1.2, 2.2),
    new MeshBasicMaterial({ color: 0xff5d5d }),
  )
  const capsule = new Mesh(
    new CapsuleGeometry(0.35, 1.1, 4, 8),
    new MeshBasicMaterial({ color: 0xffb15c }),
  )
  const pole = new Mesh(
    new CylinderGeometry(0.35, 0.35, 80, 8),
    new MeshBasicMaterial({ color: 0x7dffb3 }),
  )
  const trailPositions = new Float32Array(TRAIL * 3)
  const trailGeometry = new BufferGeometry()
  trailGeometry.setAttribute('position', new BufferAttribute(trailPositions, 3))
  trailGeometry.setDrawRange(0, 0)
  const trail = new Line(trailGeometry, new LineBasicMaterial({ color: 0xffb15c }))
  trail.frustumCulled = false
  view.scene.add(shipMesh, floor, nose, capsule, pole, trail)

  const identity = Quat.identity()
  const blended = new Vec3(0, 1, 0)
  const blendFrom = new Vec3(0, 1, 0)
  const visual = new Quat()
  const cameraPos = new Vec3()
  const body = new Vec3()
  const floorOffset = new Vec3(0, -ship.halfExtents.y + 0.05, 0)
  const noseOffset = new Vec3(0, 0, -ship.halfExtents.z + 1.2)
  const trailWorld: Vec3[] = []
  let orbitAngle = 0
  let rollAngle = 0
  let firstPerson = false
  let blendLeft = 0
  let notice = '在船舱内走动，走出线框盒子后会继承飞船速度'
  let noticeLeft = 0
  let previousParent: SpaceContainer = ship

  updateTransforms(universe)
  blended.copy(gravityUp(ship, player.worldPos))

  const stop = startLoop((dt) => {
    orbitAngle += ORBIT_OMEGA * dt
    rollAngle += ROLL_RATE * dt
    ship.localPos.set(Math.cos(orbitAngle) * ORBIT_RADIUS, 0, Math.sin(orbitAngle) * ORBIT_RADIUS)
    ship.localVel.set(
      -Math.sin(orbitAngle) * ORBIT_RADIUS * ORBIT_OMEGA,
      0,
      Math.cos(orbitAngle) * ORBIT_RADIUS * ORBIT_OMEGA,
    )
    ship.localRot.copy(Quat.fromAxisAngle(new Vec3(0, 0, 1), rollAngle))

    const look = input.consumeLook()
    if (look.x !== 0 || look.y !== 0) {
      const yaw = Quat.fromAxisAngle(new Vec3(0, 1, 0), -look.x * 0.0022)
      const pitch = Quat.fromAxisAngle(new Vec3(1, 0, 0), -look.y * 0.0022)
      player.localRot.copy(new Quat().multiplyQuats(yaw, player.localRot).multiply(pitch))
    }
    if (input.consumePress('KeyC')) firstPerson = !firstPerson
    if (input.consumePress('KeyR')) {
      ship.addChild(player)
      player.localPos.set(0, -ship.halfExtents.y, 2)
      player.localRot = Quat.identity()
      player.localVel.set(0, 0, 0)
      player.localAngVel.set(0, 0, 0)
      notice = '已回到船舱'
      noticeLeft = 2
    }

    const wish = new Vec3()
    if (input.down('KeyW')) wish.z -= 1
    if (input.down('KeyS')) wish.z += 1
    if (input.down('KeyA')) wish.x -= 1
    if (input.down('KeyD')) wish.x += 1
    if (input.down('Space')) wish.y += 1
    if (input.down('ControlLeft') || input.down('KeyQ')) wish.y -= 1

    const inShip = player.parent === ship
    if (inShip) {
      wish.y = 0
      const moved = wish.lengthSq() > 0 ? player.localRot.rotate(wish).normalize() : new Vec3()
      moved.y = 0
      if (moved.lengthSq() > 0) moved.normalizeMut().scaleMut(WALK_SPEED)
      player.localVel.copy(moved)
      player.localPos.addMut(player.localVel.scale(dt))
      player.localPos.y = -ship.halfExtents.y
    } else if (wish.lengthSq() > 0) {
      player.localVel.addMut(player.localRot.rotate(wish.normalize()).scaleMut(THRUST * dt))
      player.localPos.addMut(player.localVel.scale(dt))
    } else {
      player.localPos.addMut(player.localVel.scale(dt))
    }

    updateTransforms(universe)
    player.worldRot.rotateInto(new Vec3(0, 0.9, 0), body).addMut(player.worldPos)
    const nextParent = desiredParent(player, universe, body)
    if (nextParent !== player.parent) {
      const from = player.parent?.name ?? '无'
      blendFrom.copy(blended)
      blendLeft = 0.5
      reparent(player, nextParent)
      updateTransforms(universe)
      notice = `重绑定 ${from} → ${nextParent.name}，世界速度 ${fmt(player.worldVel.length(), 1)} m/s`
      noticeLeft = 3
    }

    const targetUp = gravityUp(player.parent ?? universe, player.worldPos)
    if (blendLeft > 0) {
      blendLeft = Math.max(0, blendLeft - dt)
      const t = 1 - blendLeft / 0.5
      blended.copy(blendFrom.lerp(targetUp, t)).normalizeMut()
    } else {
      blended.copy(targetUp)
    }

    const forward = player.worldRot.rotate(new Vec3(0, 0, -1))
    visual.copy(orientationFromUpForward(blended, forward, visual))
    const eye = firstPerson ? new Vec3(0, 1.62, 0.15) : new Vec3(0, 1.2, 5.4)
    cameraPos.copy(player.worldPos).addMut(visual.rotate(eye))
    view.floating.setCamera(cameraPos, visual)
    view.floating.pinCamera(view.camera)
    view.stars.update(visual)
    view.updateSun(visual)

    view.floating.sync(shipMesh, ship.worldPos, ship.worldRot)
    const floorWorld = ship.worldPos.clone().addMut(ship.worldRot.rotate(floorOffset))
    view.floating.sync(floor, floorWorld, ship.worldRot)
    const noseWorld = ship.worldPos.clone().addMut(ship.worldRot.rotate(noseOffset))
    view.floating.sync(nose, noseWorld, ship.worldRot)
    capsule.visible = !firstPerson
    const capsuleWorld = player.worldPos.clone().addMut(visual.rotate(new Vec3(0, 0.9, 0)))
    view.floating.sync(capsule, capsuleWorld, visual)
    view.floating.sync(pole, new Vec3(), identity)

    trailWorld.push(player.worldPos.clone())
    if (trailWorld.length > TRAIL) trailWorld.shift()
    for (let i = 0; i < trailWorld.length; i++) {
      const relative = cameraRelativePosition(cameraPos, visual, trailWorld[i]!, new Vec3())
      trailPositions[i * 3] = relative.x
      trailPositions[i * 3 + 1] = relative.y
      trailPositions[i * 3 + 2] = relative.z
    }
    trailGeometry.setDrawRange(0, trailWorld.length)
    ;(trailGeometry.getAttribute('position') as BufferAttribute).needsUpdate = true

    if (noticeLeft > 0) noticeLeft -= dt
    const parentName = player.parent?.name ?? '无'
    if (player.parent !== previousParent) previousParent = player.parent ?? universe
    const upGap = angleDegrees(blended, targetUp)
    mount.setHud(
      [
        banner(),
        'Stage 2 · 嵌套容器与出舱重绑定',
        '点击锁定鼠标 · WASD 走动 · C 切换第一/第三人称 · R 回到船舱',
        '红盒子是船头。走出线框即脱离飞船，橙线是轨迹',
        `父容器 ${parentName}`,
        `世界速度 ${fmt(player.worldVel.length(), 2)} m/s  ${fmtVec(player.worldVel, 1)}`,
        `飞船轨道速度 ${fmt(ship.worldVel.length(), 1)} m/s · 滚转 ${(rollAngle * 180 / Math.PI).toFixed(0)}°`,
        `Up 与目标重力夹角 ${upGap.toFixed(1)}°（出舱后约 0.5 秒对齐）`,
        noticeLeft > 0 ? notice : '舱内只更新相对飞船的坐标，公转和滚转不会把人甩下地板',
      ].join('\n'),
    )
    view.renderer.render(view.scene, view.camera)
  })

  return () => {
    stop()
    input.dispose()
    for (const mesh of [shipMesh, floor, nose, capsule, pole]) {
      mesh.geometry.dispose()
      const material = mesh.material
      if (!Array.isArray(material)) material.dispose()
    }
    trailGeometry.dispose()
    const trailMaterial = trail.material
    if (!Array.isArray(trailMaterial)) trailMaterial.dispose()
    view.dispose()
    mount.dispose()
  }
}

function angleDegrees(a: Vec3, b: Vec3): number {
  const denom = a.length() * b.length()
  if (denom === 0) return 0
  const cosine = Math.min(1, Math.max(-1, a.dot(b) / denom))
  return (Math.acos(cosine) * 180) / Math.PI
}
