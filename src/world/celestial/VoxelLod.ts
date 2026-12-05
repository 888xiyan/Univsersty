export type VoxelLodStage = 'L0_DEEP' | 'L1_COARSE' | 'L2_STREAM' | 'L3_SURFACE'

/** 距离是相机到天心。只改块尺度，不在壳和体素之间变形。 */
export function voxelLodStage(distance: number, radius: number): VoxelLodStage {
  if (distance > 20 * radius) return 'L0_DEEP'
  if (distance > 3 * radius) return 'L1_COARSE'
  if (distance > 1.5 * radius) return 'L2_STREAM'
  return 'L3_SURFACE'
}

/** 近地竖直量化。探针和 L3 顶面共用这一块高。 */
export function l3BlockSize(radius: number): number {
  return clamp(radius / 1500, 1, 4)
}

/**
 * 最外实心块的外表面。宏观高度落在块内时，顶面在下一个块边界上。
 */
export function outerVoxelRadius(height: number, block: number): number {
  if (!(block > 0) || !Number.isFinite(height)) return height
  const index = Math.floor((height - 1e-6) / block)
  return (index + 1) * block
}

export interface ShellGrid {
  l0: number
  l1: number
  l2: number
  l3: number
  /** 最细一层的水平块边长，沿立方体面弧长估算。 */
  fineBlock: number
}

/** 每面格子数。L2/L3 只生成相机周围的窗口，不是整颗星。 */
export function shellGrid(radius: number): ShellGrid {
  const arc = (Math.PI / 2) * Math.max(radius, 1)
  const l1Target = clamp(radius / 12, 512, 2000)
  const l1 = clamp(Math.round(arc / l1Target), 8, 24)
  const l0 = clamp(Math.round(l1 / 2), 4, 8)
  const l2Target = clamp(radius / 80, 16, 128)
  const l2 = clamp(Math.round(arc / l2Target), l1 * 2, 480)
  const fine = l3BlockSize(radius)
  const l3 = clamp(Math.round(arc / fine), l2 * 2, 8000)
  return { l0, l1, l2, l3, fineBlock: arc / l3 }
}

export function stageRank(stage: VoxelLodStage): number {
  if (stage === 'L0_DEEP') return 0
  if (stage === 'L1_COARSE') return 1
  if (stage === 'L2_STREAM') return 2
  return 3
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
