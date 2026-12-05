/**
 * 路线 D：启动时生成无缝程序化图集（CanvasTexture 原料）。
 * 正式接入前仅作 benchmark 标注与占位预览。
 */

export type AtlasTileId = 'io_sulfur' | 'io_basalt' | 'io_lava' | 'build_alloy'

const TILE = 128

function noise(x: number, y: number, seed: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + seed * 43758.5453) * 43758.5453
  return s - Math.floor(s)
}

function fillTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, base: string, accent: string, seed: number): void {
  ctx.fillStyle = base
  ctx.fillRect(ox, oy, TILE, TILE)
  for (let y = 0; y < TILE; y += 4) {
    for (let x = 0; x < TILE; x += 4) {
      const n = noise(x + ox, y + oy, seed)
      if (n > 0.72) {
        ctx.fillStyle = accent
        ctx.globalAlpha = 0.35 + n * 0.25
        ctx.fillRect(ox + x, oy + y, 3, 3)
      }
    }
  }
  ctx.globalAlpha = 1
}

/** 2×2 图集：硫 / 玄武 / 熔岩 / 合金 */
export function generateIoMaterialAtlas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = TILE * 2
  canvas.height = TILE * 2
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('proceduralAtlas 需要 2d context')
  fillTile(ctx, 0, 0, '#c9a035', '#8a6010', 1)
  fillTile(ctx, TILE, 0, '#2a2826', '#4a4540', 2)
  fillTile(ctx, 0, TILE, '#a83210', '#ff6a20', 3)
  fillTile(ctx, TILE, TILE, '#7a8490', '#b8c8e0', 4)
  return canvas
}

export function atlasTileRect(id: AtlasTileId): { u0: number; v0: number; u1: number; v1: number } {
  const map: Record<AtlasTileId, [number, number]> = {
    io_sulfur: [0, 0],
    io_basalt: [1, 0],
    io_lava: [0, 1],
    build_alloy: [1, 1],
  }
  const [col, row] = map[id]
  return { u0: col * 0.5, v0: row * 0.5, u1: (col + 1) * 0.5, v1: (row + 1) * 0.5 }
}