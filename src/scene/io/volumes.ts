import { Quat, Vec3 } from '../../core/math64'
import type { BuildPlot } from '../../voxel/BuildPlot'
import type { BlockVolume } from '../../world/entity/Walker'

export function plotVolume(plot: BuildPlot | null): BlockVolume | null {
  if (!plot) return null
  return {
    worldToLocal: (world) => plot.worldToLocal(world),
    localToWorld: (local) => plot.localToWorld(local),
    occupies: (x, y, z) => plot.grid.has(x, y, z),
  }
}

export function shipVolume(origin: Vec3, rotation: Quat, center: Vec3, blocks: ReadonlySet<string>): BlockVolume {
  return {
    worldToLocal(world) {
      return rotation.invert().rotate(world.sub(origin)).add(center)
    },
    localToWorld(local) {
      return origin.add(rotation.rotate(local.sub(center)))
    },
    occupies: (x, y, z) => blocks.has(`${x},${y},${z}`),
  }
}
