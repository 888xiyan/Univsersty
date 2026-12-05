import { fbm3 } from '../../core/noise/fbm'
import { Vec3 } from '../../core/math64'
import type { BodyKind } from './ScaleClass'

export interface MacroSample {
  height: number
  albedo: [number, number, number]
  materialId: number
}

export type SurfaceProfile = 'GENERIC' | 'IO'

export interface MacroParams {
  radius: number
  heightScale: number
  seed: number
  bodyKind: BodyKind
  /** 缺省 GENERIC，保持试验星的原公式。IO 是木卫一的硫磺平原 + 火山频率。 */
  surface?: SurfaceProfile
  continentFrequency?: number
  volcanoFrequency?: number
  volcanoMix?: number
}

/**
 * 球面方向上的宏观高度与反照率。远景外壳、getHeightAtDirection 和碰撞共用这一函数。
 * ARTIFICIAL 用脊状噪声做出金属带，避免为巨构造第二套行星类。
 */
export function sampleMacro(dir: Vec3, params: MacroParams): MacroSample {
  const len = dir.length()
  const inv = len === 0 ? 0 : 1 / len
  const x = dir.x * inv
  const y = dir.y * inv
  const z = dir.z * inv

  if (params.surface === 'IO') return sampleIo(x, y, z, params)

  const continent = fbm3(x * 1.4, y * 1.4, z * 1.4, params.seed, 5)
  const hills = fbm3(x * 7, y * 7, z * 7, params.seed + 17, 3)
  let shaped = continent * 0.78 + hills * 0.22
  if (params.bodyKind === 'ARTIFICIAL') {
    const ridge = 1 - Math.abs(continent)
    shaped = ridge * 0.85 + hills * 0.15
    shaped = shaped * 2 - 1
  }

  const height = params.radius + shaped * params.heightScale
  const t = shaped * 0.5 + 0.5
  const albedo: [number, number, number] =
    params.bodyKind === 'ARTIFICIAL'
      ? [0.45 + 0.2 * t, 0.42 + 0.12 * t, 0.32 + 0.05 * (1 - t)]
      : [0.22 + 0.38 * t, 0.28 + 0.22 * (1 - Math.abs(t - 0.45)), 0.16 + 0.12 * (1 - t)]

  return { height, albedo, materialId: params.bodyKind === 'ARTIFICIAL' ? 1 : 0 }
}

/** 木卫一：硫磺平原、玄武冷区和火山热区。高度公式不变，只把颜色分成三种地表。 */
function sampleIo(x: number, y: number, z: number, params: MacroParams): MacroSample {
  const continentFrequency = params.continentFrequency ?? 1.65
  const volcanoFrequency = params.volcanoFrequency ?? 14
  const volcanoMix = params.volcanoMix ?? 1
  const continent = fbm3(x * continentFrequency, y * continentFrequency, z * continentFrequency, params.seed, 5)
  const hills = fbm3(
    x * continentFrequency * 4.2,
    y * continentFrequency * 4.2,
    z * continentFrequency * 4.2,
    params.seed + 17,
    3,
  )
  const mask = fbm3(x * 0.8, y * 0.8, z * 0.8, params.seed + 19, 4)
  const hot = smoothstep(0.42, 0.78, mask * 0.5 + 0.5)
  const volcano = fbm3(x * volcanoFrequency, y * volcanoFrequency, z * volcanoFrequency, params.seed + 101, 3)
  const shaped = clamp(continent * 0.62 + hills * 0.2 + volcano * hot * volcanoMix, -1, 1)
  const height = params.radius + shaped * params.heightScale
  const warmth = mask * 0.5 + 0.5
  const cold = smoothstep(0.48, 0.18, warmth)
  const sulfur: [number, number, number] = [0.84, 0.64, 0.2]
  const basalt: [number, number, number] = [0.24, 0.22, 0.2]
  const lava: [number, number, number] = [0.96, 0.34, 0.07]
  const albedo = lerp3(lerp3(sulfur, basalt, cold), lava, hot)
  const materialId = hot > 0.45 ? 2 : cold > 0.45 ? 3 : 1
  return { height, albedo, materialId }
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function lerp3(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

export function latLonToDir(latDeg: number, lonDeg: number, out = new Vec3()): Vec3 {
  const lat = (latDeg * Math.PI) / 180
  const lon = (lonDeg * Math.PI) / 180
  const cosLat = Math.cos(lat)
  return out.set(cosLat * Math.cos(lon), Math.sin(lat), cosLat * Math.sin(lon))
}
