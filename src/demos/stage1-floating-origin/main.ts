import { BoxGeometry, EdgesGeometry, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial } from 'three'
import { Quat, Vec3 } from '../../core/math64'
import { cameraRelativePosition } from '../../core/floating-origin/relative'
import { banner } from '../shared/mount'
import { fmt, fmtVec } from '../shared/format'
import { PointerInput } from '../shared/input'
import { startLoop } from '../shared/loop'
import { mountDemo } from '../shared/mount'
import { createView } from '../shared/view'

const ANCHOR = 1e9

export function startStage1(): () => void {
  const mount = mountDemo('Stage 1 浮动原点')
  const view = createView(mount.canvas)
  const input = new PointerInput(mount.canvas)
  const cameraPos = new Vec3(ANCHOR - 18, 3.2, 11)
  const cameraRot = new Quat()
  let yaw = 0.45
  let pitch = -0.12
  let naive = false

  const boxAPos = new Vec3(ANCHOR, 0, 0)
  const boxBPos = new Vec3(ANCHOR + 8, 1.4, -1)
  const identity = Quat.identity()
  const boxA = makeBox(0x4cc3ff)
  const boxB = makeBox(0xffb15c)
  view.scene.add(boxA, boxB)

  const stop = startLoop((dt) => {
    const look = input.consumeLook()
    yaw -= look.x * 0.0022
    pitch = clamp(pitch - look.y * 0.0022, -1.25, 1.25)
    cameraRot.copy(Quat.fromAxisAngle(new Vec3(0, 1, 0), yaw)).multiply(Quat.fromAxisAngle(new Vec3(1, 0, 0), pitch))

    if (input.consumePress('KeyN')) naive = !naive

    const speed = (input.down('ShiftLeft') || input.down('ShiftRight') ? 48 : 12) * dt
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
    if (move.lengthSq() > 0) cameraPos.addMut(move.normalizeMut().scaleMut(speed))

    if (input.down('KeyR')) {
      cameraPos.set(ANCHOR - 18, 3.2, 11)
      yaw = 0.45
      pitch = -0.12
    }

    if (naive) {
      view.stars.points.visible = false
      view.camera.position.set(cameraPos.x, cameraPos.y, cameraPos.z)
      view.camera.quaternion.set(cameraRot.x, cameraRot.y, cameraRot.z, cameraRot.w)
      view.camera.updateMatrixWorld(true)
      placeNaive(boxA, boxAPos)
      placeNaive(boxB, boxBPos)
      view.sun.position.set(0.6, 0.4, 0.3)
    } else {
      view.stars.points.visible = true
      view.floating.setCamera(cameraPos, cameraRot)
      view.floating.pinCamera(view.camera)
      view.floating.sync(boxA, boxAPos, identity)
      view.floating.sync(boxB, boxBPos, identity)
      view.stars.update(cameraRot)
      view.updateSun(cameraRot)
    }

    const trueDistance = boxAPos.distance(boxBPos)
    const relA = cameraRelativePosition(cameraPos, naive ? identity : cameraRot, boxAPos)
    const relB = cameraRelativePosition(cameraPos, naive ? identity : cameraRot, boxBPos)
    const rendered = float32Distance(relA, relB)
    const naiveDistance = float32Distance(boxAPos, boxBPos)
    const threeCamera = view.camera.position

    mount.setHud(
      [
        banner(),
        'Stage 1 · 双精度坐标 + 浮动原点',
        naive ? '模式：朴素 Float32（应看见方块粘连或跳动）' : '模式：浮动原点（贴脸应无抖动）',
        '点击画面锁定鼠标 · WASD 移动 · 空格/Ctrl 升降 · Shift 加速',
        'N 切换对照 · R 回到 10⁹ 米处的两个方块',
        `相机全局 ${fmtVec(cameraPos, 3)}`,
        `Three.js 相机 (${threeCamera.x.toFixed(3)}, ${threeCamera.y.toFixed(3)}, ${threeCamera.z.toFixed(3)})`,
        `方块真实间距 ${trueDistance.toFixed(4)} m`,
        `相对坐标降成 Float32 后的间距 ${rendered.toFixed(4)} m`,
        `全局 X 相差 ${(boxBPos.x - boxAPos.x).toFixed(2)} m，直接转 Float32 后只剩 ${(Math.fround(boxBPos.x) - Math.fround(boxAPos.x)).toFixed(2)} m`,
        `全局坐标整体丢进 Float32 后的三维间距 ${naiveDistance.toFixed(4)} m`,
      ].join('\n'),
    )
    view.renderer.render(view.scene, view.camera)
  })

  return () => {
    stop()
    input.dispose()
    boxA.geometry.dispose()
    boxB.geometry.dispose()
    disposeMaterial(boxA)
    disposeMaterial(boxB)
    view.dispose()
    mount.dispose()
  }
}

function makeBox(color: number): Mesh {
  const geometry = new BoxGeometry(2, 2, 2)
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color }))
  const edges = new LineSegments(
    new EdgesGeometry(geometry),
    new LineBasicMaterial({ color: 0xffffff }),
  )
  mesh.add(edges)
  return mesh
}

function placeNaive(mesh: Mesh, position: Vec3): void {
  mesh.matrixAutoUpdate = true
  mesh.position.set(position.x, position.y, position.z)
  mesh.quaternion.identity()
  mesh.scale.set(1, 1, 1)
  mesh.updateMatrix()
}

function float32Distance(a: Vec3, b: Vec3): number {
  return Math.hypot(
    Math.fround(a.x) - Math.fround(b.x),
    Math.fround(a.y) - Math.fround(b.y),
    Math.fround(a.z) - Math.fround(b.z),
  )
}

function disposeMaterial(mesh: Mesh): void {
  const material = mesh.material
  if (!Array.isArray(material)) material.dispose()
  mesh.traverse((child) => {
    if (child instanceof LineSegments) {
      child.geometry.dispose()
      const lineMaterial = child.material
      if (!Array.isArray(lineMaterial)) lineMaterial.dispose()
    }
  })
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
