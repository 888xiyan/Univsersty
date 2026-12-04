/** 半径小于 1 km 的天体始终走体素；大于等于 1 km 走行星级双表征。 */
export const PLANETARY_RADIUS_M = 1_000

export type ScaleClass = 'REGULAR' | 'PLANETARY'
export type BodyKind = 'NATURAL' | 'ARTIFICIAL'
export type RepresentationStage = 'S1_DEEP' | 'S2_CONTINUOUS' | 'S3_MORPH' | 'S4_VOXEL'

export function scaleClassFromRadius(radius: number): ScaleClass {
  return radius < PLANETARY_RADIUS_M ? 'REGULAR' : 'PLANETARY'
}
