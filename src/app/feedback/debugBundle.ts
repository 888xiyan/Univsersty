export interface DebugBundleInput {
  version: string
  channel: string
  renderer: string
  fps: number
  consoleLines: readonly string[]
  position: [number, number, number]
  parents: readonly string[]
  note?: { type?: string; summary?: string; steps?: string }
  leaves?: number
  voxelStage?: string | null
  blockSize?: number
  visual?: Record<string, unknown>
  materialStrategy?: string
}

export function buildDebugBundle(input: DebugBundleInput): Record<string, unknown> {
  return {
    version: input.version,
    channel: input.channel,
    renderer: input.renderer,
    fps: Math.round(input.fps),
    console: input.consoleLines.slice(-50),
    position: input.position,
    parents: input.parents,
    note: input.note ?? {},
    leaves: input.leaves ?? null,
    voxelStage: input.voxelStage ?? null,
    blockSize: input.blockSize ?? null,
    visual: input.visual ?? null,
    materialStrategy: input.materialStrategy ?? null,
  }
}

export function rememberConsoleLine(buffer: string[], line: string, limit = 50): string[] {
  buffer.push(line)
  if (buffer.length > limit) buffer.splice(0, buffer.length - limit)
  return buffer
}
