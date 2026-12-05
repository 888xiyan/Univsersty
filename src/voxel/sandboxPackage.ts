import { Vec3 } from '../core/math64'
import { BuildPlot } from './BuildPlot'

export const SANDBOX_KEY = 'univsersty:alpha7:sandbox'

export interface SandboxPackage {
  version: 1
  blocks: Array<[number, number, number, number]>
}

/** 工程沙盒导出的方块。木卫一空着的基地会按这个格子挂回去。 */
export function packSandbox(blocks: readonly [number, number, number, number][]): string {
  const pack: SandboxPackage = { version: 1, blocks: blocks.map((cell) => [cell[0], cell[1], cell[2], cell[3]]) }
  return JSON.stringify(pack)
}

export function unpackSandbox(raw: string | null): SandboxPackage {
  if (!raw) return { version: 1, blocks: [] }
  let parsed: Partial<SandboxPackage>
  try {
    parsed = JSON.parse(raw) as Partial<SandboxPackage>
  } catch {
    return { version: 1, blocks: [] }
  }
  if (parsed.version !== 1 || !Array.isArray(parsed.blocks)) return { version: 1, blocks: [] }
  const blocks: Array<[number, number, number, number]> = []
  for (const cell of parsed.blocks) {
    if (!Array.isArray(cell) || cell.length < 4) continue
    const [x, y, z, id] = cell
    if (![x, y, z, id].every((value) => typeof value === 'number' && Number.isFinite(value))) continue
    if (id === 0) continue
    blocks.push([x, y, z, id])
  }
  return { version: 1, blocks }
}

/** 把沙盒格子铺进基地。已有的格子保留，没有基地就在锚点新开一块。 */
export function applySandbox(
  plot: BuildPlot | null,
  pack: SandboxPackage,
  position: Vec3,
  up: Vec3,
  forward: Vec3,
): BuildPlot {
  const target = plot ?? BuildPlot.fromSurface(position, up, forward)
  for (const [x, y, z, id] of pack.blocks) {
    if (!target.grid.has(x, y, z)) target.grid.set(x, y, z, id)
  }
  return target
}
