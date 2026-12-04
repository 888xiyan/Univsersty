import { fbm3 } from '../../core/noise/fbm'
import { Vec3 } from '../../core/math64'
import type { BodyKind } from './ScaleClass'

export interface MacroSample {
  height: number
  albedo: [number, number, number]
  materialId: number
}

export interface MacroParams {
  radius: number
  heightScale: number
  seed: number
  bodyKind: BodyKind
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

export function latLonToDir(latDeg: number, lonDeg: number, out = new Vec3()): Vec3 {
  const lat = (latDeg * Math.PI) / 180
  const lon = (lonDeg * Math.PI) / 180
  const cosLat = Math.cos(lat)
  return out.set(cosLat * Math.cos(lon), Math.sin(lat), cosLat * Math.sin(lon))
}
