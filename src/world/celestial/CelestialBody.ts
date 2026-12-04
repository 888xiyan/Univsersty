import { GRAVITY_SPHERICAL } from '../../core/container/GravityModel'
import { SpaceContainer } from '../../core/container/SpaceContainer'
import { Vec3 } from '../../core/math64'
import { latLonToDir, sampleMacro, type MacroParams, type MacroSample, type SurfaceProfile } from './MacroSurface'
import { scaleClassFromRadius, type BodyKind, type ScaleClass } from './ScaleClass'
import { VoxelChunkStore } from './VoxelChunkStore'

export interface CelestialBodyOptions {
  name?: string
  radius: number
  heightScale?: number
  seed?: number
  bodyKind?: BodyKind
}

/**
 * 自然行星和行星级巨构的唯一类型。REGULAR 不走四叉树；
 * 最小 MVP 的演示星球都是 PLANETARY，并且只画 S2 连续壳。
 */
export class CelestialBody extends SpaceContainer {
  readonly radius: number
  heightScale: number
  seed: number
  readonly bodyKind: BodyKind
  readonly scaleClass: ScaleClass
  readonly voxelChunks = new VoxelChunkStore()
  surface: SurfaceProfile = 'GENERIC'
  continentFrequency = 1.4
  volcanoFrequency = 11
  volcanoMix = 0.8

  constructor(options: CelestialBodyOptions) {
    super(options.name ?? 'celestial')
    this.radius = options.radius
    this.heightScale = options.heightScale ?? options.radius * 0.04
    this.seed = options.seed ?? 1
    this.bodyKind = options.bodyKind ?? 'NATURAL'
    this.scaleClass = scaleClassFromRadius(this.radius)
    this.gravity = GRAVITY_SPHERICAL
    this.shape = 'sphere'
    this.boundingRadius = this.radius + this.heightScale
  }

  macroParams(): MacroParams {
    return {
      radius: this.radius,
      heightScale: this.heightScale,
      seed: this.seed,
      bodyKind: this.bodyKind,
      surface: this.surface,
      continentFrequency: this.continentFrequency,
      volcanoFrequency: this.volcanoFrequency,
      volcanoMix: this.volcanoMix,
    }
  }

  /** 调试面板改高度后，包围球跟着变，避免着陆判定用旧半径。 */
  setHeightScale(heightScale: number): void {
    this.heightScale = heightScale
    this.boundingRadius = this.radius + heightScale
  }

  macroFunction(dir: Vec3): MacroSample {
    return sampleMacro(dir, this.macroParams())
  }

  /**
   * 碰撞与外壳顶点的径向高度。没有近地体素柱时就是宏观噪声。
   * 柱心用柱高，边界带里和宏观高度混合。
   */
  getHeightAtDirection(dir: Vec3): number {
    const macro = this.macroFunction(dir).height
    const voxel = this.voxelChunks.sample(dir)
    if (!voxel) return macro
    return macro + (voxel.height - macro) * voxel.weight
  }

  getTerrainHeight(latDeg: number, lonDeg: number): number {
    return this.getHeightAtDirection(latLonToDir(latDeg, lonDeg))
  }
}
