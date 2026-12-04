import { Quat, Vec3 } from '../core/math64'
import { VoxelGrid, type VoxelCell } from './VoxelGrid'

export interface PlotSave {
  version: 1
  blockSize: number
  position: [number, number, number]
  rotation: [number, number, number, number]
  blocks: Array<[number, number, number, number]>
}

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** 基地局部坐标。Y 轴沿地表法线，格子在这个平面里保持直角，不跟球面弯曲。 */
export class BuildPlot {
  readonly grid = new VoxelGrid()

  constructor(
    readonly position: Vec3,
    readonly rotation: Quat,
    readonly blockSize = 1,
  ) {}

  static fromSurface(position: Vec3, up: Vec3, forward: Vec3, blockSize = 1): BuildPlot {
    return new BuildPlot(position.clone(), rotationFromUpForward(up, forward), blockSize)
  }

  place(x: number, y: number, z: number, id: number): boolean {
    if (id === 0 || this.grid.has(x, y, z)) return false
    this.grid.set(x, y, z, id)
    return true
  }

  remove(x: number, y: number, z: number): boolean {
    if (!this.grid.has(x, y, z)) return false
    this.grid.set(x, y, z, 0)
    return true
  }

  worldToLocal(world: Vec3, out = new Vec3()): Vec3 {
    const delta = world.sub(this.position)
    return this.rotation.invert().rotateInto(delta, out)
  }

  localToWorld(local: Vec3, out = new Vec3()): Vec3 {
    this.rotation.rotateInto(local, out)
    return out.addMut(this.position)
  }

  cellOf(world: Vec3): [number, number, number] {
    const local = this.worldToLocal(world)
    return [
      Math.floor(local.x / this.blockSize),
      Math.floor(local.y / this.blockSize),
      Math.floor(local.z / this.blockSize),
    ]
  }

  toCells(): VoxelCell[] {
    return this.grid.entries()
  }
}

/** 命中点沿法线推进，并跳过已经占用的格子，方便对着同一面连续堆叠。 */
export function targetCell(plot: BuildPlot, worldPoint: Vec3, worldNormal: Vec3): [number, number, number] {
  const normal = worldNormal.lengthSq() === 0 ? new Vec3(0, 1, 0) : worldNormal.normalize()
  let point = worldPoint.add(normal.scale(plot.blockSize * 0.05))
  let cell = plot.cellOf(point)
  for (let step = 0; step < 64 && plot.grid.has(cell[0], cell[1], cell[2]); step++) {
    point = point.add(normal.scale(plot.blockSize))
    cell = plot.cellOf(point)
  }
  return cell
}

/** 沿法线退回实体内部，用来拆除被点中的那一格。 */
export function solidCell(plot: BuildPlot, worldPoint: Vec3, worldNormal: Vec3): [number, number, number] {
  const normal = worldNormal.lengthSq() === 0 ? new Vec3(0, 1, 0) : worldNormal.normalize()
  return plot.cellOf(worldPoint.sub(normal.scale(plot.blockSize * 0.05)))
}

function rotationFromUpForward(up: Vec3, forward: Vec3): Quat {
  if (up.lengthSq() === 0) return Quat.identity()
  const y = up.normalize()
  let projected = forward.sub(y.scale(forward.dot(y)))
  if (projected.lengthSq() < 1e-8) {
    const ref = Math.abs(y.y) > 0.9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)
    projected = ref.sub(y.scale(y.dot(ref)))
  }
  const ahead = projected.normalize()
  const back = ahead.scale(-1)
  const right = y.cross(back).normalize()
  const upright = back.cross(right).normalize()
  return Quat.fromBasis(right, upright, back)
}

export function plotStorageKey(seed: number): string {
  return `univsersty:alpha2:plot:${seed}`
}

export function savePlot(store: KeyValueStore, seed: number, plot: BuildPlot | null): void {
  const key = plotStorageKey(seed)
  if (!plot || plot.grid.size === 0) {
    store.removeItem(key)
    return
  }
  const save: PlotSave = {
    version: 1,
    blockSize: plot.blockSize,
    position: [plot.position.x, plot.position.y, plot.position.z],
    rotation: [plot.rotation.x, plot.rotation.y, plot.rotation.z, plot.rotation.w],
    blocks: plot.toCells().map((cell) => [cell.x, cell.y, cell.z, cell.id]),
  }
  try {
    store.setItem(key, JSON.stringify(save))
  } catch (error) {
    console.error('基地存档写入失败', error)
  }
}

export function loadPlot(store: KeyValueStore, seed: number): BuildPlot | null {
  const raw = store.getItem(plotStorageKey(seed))
  if (!raw) return null
  let save: PlotSave
  try {
    save = JSON.parse(raw) as PlotSave
  } catch {
    return null
  }
  if (save.version !== 1 || !Array.isArray(save.blocks) || !Array.isArray(save.position) || !Array.isArray(save.rotation)) {
    return null
  }
  const plot = new BuildPlot(
    new Vec3(save.position[0], save.position[1], save.position[2]),
    new Quat(save.rotation[0], save.rotation[1], save.rotation[2], save.rotation[3]),
    save.blockSize || 1,
  )
  for (const [x, y, z, id] of save.blocks) plot.grid.set(x, y, z, id)
  return plot
}
