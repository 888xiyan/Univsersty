import { BoxGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector2, type Camera, type Object3D, type Intersection } from 'three'
import { Quat, Vec3 } from '../../core/math64'
import type { FloatingOrigin } from '../../render/FloatingOrigin'
import { PlotRenderer } from '../../render/PlotRenderer'
import {
  BuildPlot,
  loadPlot,
  savePlot,
  solidCell,
  targetCell,
  type KeyValueStore,
} from '../../voxel/BuildPlot'
import { applySandbox, type SandboxPackage } from '../../voxel/sandboxPackage'
import { BUILD_PALETTE, buildBlock, paletteRecord } from '../../voxel/blockPalette'
import type { BlockVolume } from '../../world/entity/Walker'
import { plotVolume } from './volumes'

const PALETTE = paletteRecord()

/** 木卫一上的一块基地：首块对齐法线，之后在这块直角网格里放和拆。 */
export class IoBuilding {
  readonly renderer = new PlotRenderer()
  readonly ghost: Mesh
  enabled = false
  private plot: BuildPlot | null = null
  private materialId = BUILD_PALETTE[0]!.id
  private readonly raycaster = new Raycaster()
  private readonly center = new Vector2(0, 0)
  private seed: number

  constructor(
    scene: { add(object: Object3D): void },
    seed: number,
    private readonly store: KeyValueStore,
    private readonly options: { flat?: boolean } = {},
  ) {
    this.seed = seed
    this.ghost = new Mesh(
      new BoxGeometry(0.98, 0.98, 0.98),
      new MeshBasicMaterial({ color: 0xfff2c4, transparent: true, opacity: 0.45, depthWrite: false }),
    )
    this.ghost.userData.kind = 'ghost'
    this.ghost.raycast = () => {}
    this.ghost.visible = false
    this.renderer.root.add(this.ghost)
    scene.add(this.renderer.root)
    this.plot = loadPlot(store, seed)
    this.rebuild()
  }

  syncSeed(seed: number): void {
    if (seed === this.seed) return
    this.seed = seed
    this.plot = loadPlot(this.store, seed)
    this.rebuild()
  }

  toggle(): void {
    this.enabled = !this.enabled
    if (!this.enabled) this.ghost.visible = false
  }

  select(id: number): void {
    if (BUILD_PALETTE.some((block) => block.id === id)) this.materialId = id
  }

  place(camera: Camera, cameraPos: Vec3, cameraRot: Quat, planetPos: Vec3): boolean {
    const hit = this.pick(camera)
    if (!hit) return false
    const point = toWorld(hit.point, cameraPos, cameraRot)
    const normal = toWorldDirection(hit.normal, cameraRot)
    if (!this.plot) {
      const frame = this.surfaceFrame(point, planetPos, cameraRot)
      this.plot = BuildPlot.fromSurface(point, frame.up, frame.forward)
      this.plot.place(0, 0, 0, this.materialId)
    } else {
      const [x, y, z] = targetCell(this.plot, point, normal)
      if (!this.plot.place(x, y, z, this.materialId)) return false
    }
    this.persist()
    return true
  }

  remove(camera: Camera, cameraPos: Vec3, cameraRot: Quat): boolean {
    if (!this.plot) return false
    const hit = this.pick(camera)
    if (!hit) return false
    const point = toWorld(hit.point, cameraPos, cameraRot)
    const normal = toWorldDirection(hit.normal, cameraRot)
    const cell = this.cellToRemove(point, normal)
    if (!cell || !this.plot.remove(cell[0], cell[1], cell[2])) return false
    if (this.plot.grid.size === 0) this.plot = null
    this.persist()
    return true
  }

  aim(camera: Camera, cameraPos: Vec3, cameraRot: Quat, planetPos: Vec3): void {
    this.preview = null
    if (!this.enabled) {
      this.ghost.visible = false
      return
    }
    const hit = this.pick(camera)
    if (!hit) {
      this.ghost.visible = false
      return
    }
    const point = toWorld(hit.point, cameraPos, cameraRot)
    const normal = toWorldDirection(hit.normal, cameraRot)
    let cell: [number, number, number]
    if (!this.plot) cell = [0, 0, 0]
    else cell = targetCell(this.plot, point, normal)
    if (this.plot?.grid.has(cell[0], cell[1], cell[2])) {
      this.ghost.visible = false
      return
    }
    this.ghost.position.set(cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5)
    this.ghost.visible = true
    if (!this.plot) {
      const frame = this.surfaceFrame(point, planetPos, cameraRot)
      const preview = BuildPlot.fromSurface(point, frame.up, frame.forward)
      this.ghost.position.set(0.5, 0.5, 0.5)
      // 预览锚点只用于这一帧的根变换，真正落地仍在 place()。
      this.preview = preview
    } else {
      this.preview = null
    }
  }

  private preview: BuildPlot | null = null

  sync(floating: FloatingOrigin): void {
    const shown = this.preview ?? this.plot
    if (!shown) {
      this.renderer.root.visible = false
      return
    }
    this.renderer.root.visible = true
    floating.sync(this.renderer.root, shown.position, shown.rotation)
  }

  blockCount(): number {
    return this.plot?.grid.size ?? 0
  }

  cells(): Array<[number, number, number, number]> {
    return (this.plot?.toCells() ?? []).map((cell) => [cell.x, cell.y, cell.z, cell.id])
  }

  /** 沙盒格子挂到这块基地上。已有的格子不动。 */
  adoptSandbox(pack: SandboxPackage, position: Vec3, up: Vec3, forward: Vec3): number {
    if (pack.blocks.length === 0) return this.blockCount()
    this.plot = applySandbox(this.plot, pack, position, up, forward)
    this.persist()
    return this.blockCount()
  }

  ensurePlot(position: Vec3, up: Vec3, forward: Vec3): void {
    if (this.plot) return
    this.plot = BuildPlot.fromSurface(position, up, forward)
    this.rebuild()
  }

  volume(): BlockVolume | null {
    return plotVolume(this.plot)
  }

  hud(): string {
    const block = buildBlock(this.materialId)
    const count = this.plot?.grid.size ?? 0
    const state = this.enabled ? '开' : '关'
    return `建造 ${state} · ${block.name} · 基地 ${count} 块 · B 开关 · 左键放 · 右键拆 · 1/2/3/4 选材 · C 人称`
  }

  dispose(): void {
    this.renderer.dispose()
    this.ghost.geometry.dispose()
    const material = this.ghost.material
    if (!Array.isArray(material)) material.dispose()
  }

  private surfaceFrame(point: Vec3, planetPos: Vec3, cameraRot: Quat): { up: Vec3; forward: Vec3 } {
    const forward = cameraRot.rotate(new Vec3(0, 0, -1))
    if (this.options.flat) return { up: new Vec3(0, 1, 0), forward }
    const up = point.sub(planetPos)
    if (up.lengthSq() === 0) up.set(0, 0, 1)
    return { up, forward }
  }

  private persist(): void {
    savePlot(this.store, this.seed, this.plot)
    this.rebuild()
  }

  private rebuild(): void {
    this.renderer.rebuild(this.plot?.toCells() ?? [], PALETTE, this.plot?.blockSize ?? 1)
  }

  private cellToRemove(point: Vec3, normal: Vec3): [number, number, number] | null {
    if (!this.plot) return null
    const faced = solidCell(this.plot, point, normal)
    if (this.plot.grid.has(faced[0], faced[1], faced[2])) return faced
    const inside = this.plot.cellOf(point)
    if (this.plot.grid.has(inside[0], inside[1], inside[2])) return inside
    const local = this.plot.worldToLocal(point)
    let best: [number, number, number] | null = null
    let bestDistance = this.plot.blockSize * 3.2
    for (const cell of this.plot.toCells()) {
      const dx = local.x - (cell.x + 0.5) * this.plot.blockSize
      const dy = local.y - (cell.y + 0.5) * this.plot.blockSize
      const dz = local.z - (cell.z + 0.5) * this.plot.blockSize
      const distance = Math.hypot(dx, dy, dz)
      if (distance < bestDistance) {
        bestDistance = distance
        best = [cell.x, cell.y, cell.z]
      }
    }
    return best
  }

  private pick(camera: Camera): { point: Vec3; normal: Vec3; kind: string } | null {
    this.raycaster.setFromCamera(this.center, camera)
    const hits = this.raycaster.intersectObjects(this.renderer.root.parent?.children ?? [], true)
    for (const hit of hits) {
      const kind = String(hit.object.userData.kind ?? '')
      if (kind !== 'terrain' && kind !== 'plot' && kind !== 'ship') continue
      return { point: pointOf(hit), normal: normalOf(hit), kind }
    }
    return null
  }
}

function pointOf(hit: Intersection): Vec3 {
  return new Vec3(hit.point.x, hit.point.y, hit.point.z)
}

function normalOf(hit: Intersection): Vec3 {
  const face = hit.face?.normal
  if (!face) return new Vec3(0, 1, 0)
  const transformed = face.clone().transformDirection(hit.object.matrixWorld)
  return new Vec3(transformed.x, transformed.y, transformed.z)
}

function toWorld(cameraRelative: Vec3, cameraPos: Vec3, cameraRot: Quat): Vec3 {
  return cameraPos.add(cameraRot.rotate(cameraRelative))
}

function toWorldDirection(cameraRelative: Vec3, cameraRot: Quat): Vec3 {
  return cameraRot.rotate(cameraRelative)
}
