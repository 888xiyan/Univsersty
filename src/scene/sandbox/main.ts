import { DoubleSide, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry } from 'three'
import { Quat, Vec3 } from '../../core/math64'
import { createView } from '../../demos/shared/view'
import { banner, mountDemo } from '../../demos/shared/mount'
import { PointerInput } from '../../demos/shared/input'
import { startLoop } from '../../demos/shared/loop'
import { orientOnSurface } from '../../game/camera/look'
import { FeedbackPanel, installConsoleTrace } from '../../app/feedback/FeedbackPanel'
import { StoryModePanel } from '../../narrative/StoryModePanel'
import { restoreRegistry } from '../../narrative/storyBindings'
import { IoBuilding } from '../io/building'
import { packSandbox, SANDBOX_KEY, unpackSandbox } from '../../voxel/sandboxPackage'
import type { KeyValueStore } from '../../voxel/BuildPlot'

const memory: KeyValueStore = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
}

/** 平坦工程沙盒。不加载太阳系，造好的格子导出后挂回木卫一。 */
export function startSandbox(): () => void {
  const mount = mountDemo('工程沙盒')
  const view = createView(mount.canvas)
  view.camera.far = 400
  view.camera.updateProjectionMatrix()
  const floorRoot = new Object3D()
  const floor = new Mesh(
    new PlaneGeometry(80, 80),
    new MeshBasicMaterial({ color: 0x243044, side: DoubleSide }),
  )
  floor.rotation.x = Math.PI / 2
  floor.userData.kind = 'terrain'
  floorRoot.add(floor)
  view.scene.add(floorRoot)
  const building = new IoBuilding(view.scene, 0, memory, { flat: true })
  const origin = new Vec3(0, 0, 0)
  const up = new Vec3(0, 1, 0)
  const forward = new Vec3(1, 0, 0)
  building.ensurePlot(origin, up, forward)
  const imported = unpackSandbox(localStorage.getItem(SANDBOX_KEY))
  if (imported.blocks.length > 0) building.adoptSandbox(imported, origin, up, forward)
  building.enabled = true

  const registry = restoreRegistry(localStorage)
  const trace = installConsoleTrace()
  const feedback = new FeedbackPanel(mount.canvas.parentElement ?? document.body, () => ({
    renderer: view.renderer.getContext().constructor.name,
    fps,
    position: [cameraPos.x, cameraPos.y, cameraPos.z],
    parents: ['sandbox'],
    consoleLines: trace.lines,
  }))
  const story = new StoryModePanel(mount.canvas.parentElement ?? document.body, registry, localStorage, () => feedback.toggle())
  const toolbar = document.createElement('div')
  toolbar.className = 'sandbox-toolbar'
  const exportButton = document.createElement('button')
  exportButton.type = 'button'
  exportButton.textContent = '导出到木卫一'
  const back = document.createElement('a')
  back.href = '/scene/io'
  back.textContent = '带回木卫一'
  const storyButton = document.createElement('button')
  storyButton.type = 'button'
  storyButton.textContent = '剧情模式'
  toolbar.append(exportButton, storyButton, back)
  mount.canvas.parentElement?.append(toolbar)
  let exportNote = imported.blocks.length > 0 ? `已载入 ${imported.blocks.length} 块` : '还没有导出'
  const publish = () => {
    const blocks = building.cells()
    localStorage.setItem(SANDBOX_KEY, packSandbox(blocks))
    exportNote = `已导出 ${blocks.length} 块`
  }
  exportButton.addEventListener('click', publish)
  back.addEventListener('click', (event) => {
    event.preventDefault()
    publish()
    window.location.assign('/scene/io')
  })
  storyButton.addEventListener('click', () => story.toggle())

  const input = new PointerInput(mount.canvas)
  const cameraPos = new Vec3(0, 6, 12)
  let yaw = Math.PI / 2
  let pitch = -0.5
  let cameraRot = new Quat()
  let fps = 30
  let publishedCount = building.blockCount()
  const stop = startLoop((dt) => {
    const frameRate = dt > 0 ? 1 / dt : fps
    fps = fps * 0.9 + frameRate * 0.1
    if (input.consumePress('Escape')) {
      if (feedback.isOpen) feedback.close()
      else story.toggle()
    }
    const paused = feedback.isOpen || story.isOpen
    const look = input.consumeLook()
    if (!paused) {
      yaw -= look.x * 0.0022
      pitch = Math.max(-1.2, Math.min(1.1, pitch - look.y * 0.0022))
    }
    cameraRot = orientOnSurface(up, yaw, pitch)
    if (!paused) {
      const wish = axes(input)
      const ahead = cameraRot.rotate(new Vec3(0, 0, -1)).scale(wish.forward * 12 * dt)
      const right = cameraRot.rotate(new Vec3(1, 0, 0)).scale(wish.right * 12 * dt)
      cameraPos.addMut(ahead).addMut(right)
      if (input.down('Space')) cameraPos.y += 8 * dt
      if (input.down('ShiftLeft') || input.down('ShiftRight')) cameraPos.y -= 8 * dt
    }
    if (!paused && input.consumePress('Digit1')) building.select(1)
    if (!paused && input.consumePress('Digit2')) building.select(2)
    if (!paused && input.consumePress('Digit3')) building.select(3)
    if (!paused && input.consumePress('Digit4')) building.select(4)
    if (!paused && input.consumePress('KeyB')) building.toggle()
    const placeClick = input.consumeClick(0)
    const removeClick = input.consumeClick(2)
    if (!paused && building.enabled && placeClick) building.place(view.camera, cameraPos, cameraRot, origin)
    if (!paused && building.enabled && removeClick) building.remove(view.camera, cameraPos, cameraRot)
    if (building.blockCount() !== publishedCount) {
      publish()
      publishedCount = building.blockCount()
    }
    building.aim(view.camera, cameraPos, cameraRot, origin)

    view.floating.setCamera(cameraPos, cameraRot)
    view.floating.pinCamera(view.camera)
    view.stars.update(cameraRot)
    view.updateSun(cameraRot)
    view.floating.sync(floorRoot, origin, new Quat())
    building.sync(view.floating)
    mount.setHud(
      [
        banner(),
        'Alpha-7 · 工程沙盒',
        '平坦白膜 · 不加载太阳系',
        `格子 ${building.blockCount()} · ${exportNote}`,
        `剧情名字 ${registry.list().length} 个`,
        'WASD 移动 · 空格上升 · 左键放 · 右键拆 · 1/2/3/4 选材',
        'Esc 剧情模式 · 导出后从「带回木卫一」回去看',
      ].join('\n'),
    )
    view.renderer.render(view.scene, view.camera)
  })

  return () => {
    stop()
    input.dispose()
    building.dispose()
    floor.geometry.dispose()
    const material = floor.material
    if (!Array.isArray(material)) material.dispose()
    story.dispose()
    feedback.dispose()
    trace.dispose()
    toolbar.remove()
    view.dispose()
    mount.dispose()
  }
}

function axes(input: PointerInput): { right: number; forward: number } {
  let right = 0
  let forward = 0
  if (input.down('KeyW')) forward += 1
  if (input.down('KeyS')) forward -= 1
  if (input.down('KeyD')) right += 1
  if (input.down('KeyA')) right -= 1
  return { right, forward }
}
