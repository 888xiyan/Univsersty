import type { FaceId } from './CubeSphere'
import type { SurfaceProfile } from './MacroSurface'
import type { BodyKind } from './ScaleClass'

export interface ChunkBuildRequest {
  type: 'BUILD_CHUNK'
  id: number
  face: FaceId
  depth: number
  ix: number
  iy: number
  radius: number
  heightScale: number
  seed: number
  bodyKind: BodyKind
  gridRes: number
  surface?: SurfaceProfile
  continentFrequency?: number
  volcanoFrequency?: number
  volcanoMix?: number
  /** 缺省拉裙边。只有和邻块差了两层以上才设为 true。 */
  skirt?: boolean
}

export interface ChunkBuildResponse {
  type: 'CHUNK_MESH'
  id: number
  positions: ArrayBuffer
  normals: ArrayBuffer
  colors: ArrayBuffer
  indices: ArrayBuffer
  center: [number, number, number]
}

export function isChunkResponse(data: unknown): data is ChunkBuildResponse {
  return typeof data === 'object' && data !== null && (data as ChunkBuildResponse).type === 'CHUNK_MESH'
}
