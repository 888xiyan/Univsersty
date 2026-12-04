import type { RepresentationStage } from './ScaleClass'

/**
 * 行星级四阶段。最小 MVP 只渲染 S2 连续壳，阶段函数先固定下来供后续切换。
 * d、R 都是米。
 */
export function representationStage(distance: number, radius: number): RepresentationStage {
  if (distance > 20 * radius) return 'S1_DEEP'
  if (distance > 3 * radius) return 'S2_CONTINUOUS'
  if (distance > 1.5 * radius) return 'S3_MORPH'
  return 'S4_VOXEL'
}
