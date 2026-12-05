import { GRAVITY_SPHERICAL } from '../../core/container/GravityModel'
import { SpaceContainer } from '../../core/container/SpaceContainer'
import { Vec3 } from '../../core/math64'
import { latLonToDir, sampleMacro, type MacroParams, type MacroSample, type SurfaceProfile } from './MacroSurface'
import { scaleClassFromRadius, type BodyKind, type ScaleClass } from './ScaleClass'
import { l3BlockSize, outerVoxelRadius } from './VoxelLod'
import { VoxelChunkStore } from './VoxelChunkStore'

export interface CelestialBodyOptions {
  name?: string
  radius: number
  heightScale?: number
  seed?: number
  bodyKind?: BodyKind
}

/**
 * 自然行星和行星级巨构的唯一类型。REGULAR 不走球面分块；
 * PLANETARY 的主路径是 L0–L3 体素壳，高度按最外实心块量化。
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
   * 径向是否落在宏观壳里面。渲染用量化后的块顶，不用这条连续边界。
   */
  fillRule(dir: Vec3, radius: number): boolean {
    return radius <= this.macroFunction(dir).height
  }

  /**
   * 碰撞和 L3 顶面的径向高度。没有体素柱时，取包住宏观表面的那一块的外表面。
   * 柱心用柱高，边界带里和宏观高度混合，不再量化。
   */
  surfaceSample(dir: Vec3): { height: number; albedo: [number, number, number] } {
    const macro = this.macroFunction(dir)
    const column = this.voxelChunks.sample(dir)
    if (column) {
      return { height: macro.height + (column.height - macro.height) * column.weight, albedo: macro.albedo }
    }
    return { height: outerVoxelRadius(macro.height, l3BlockSize(this.radius)), albedo: macro.albedo }
  }

  getHeightAtDirection(dir: Vec3): number {
    return this.surfaceSample(dir).height
  }

  getTerrainHeight(latDeg: number, lonDeg: number): number {
    return this.getHeightAtDirection(latLonToDir(latDeg, lonDeg))
  }
}
