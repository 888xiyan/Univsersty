import { CelestialBody } from '../celestial/CelestialBody'

/** 白膜木卫一。半径是可玩缩比，不是真实的 1821 km。 */
export const IO_DEFAULTS = {
  seed: 18_216_001,
  radius: 6_000,
  heightScale: 420,
  continentFrequency: 1.65,
  volcanoFrequency: 14,
  volcanoMix: 1,
} as const

export interface IoSurfaceControls {
  seed?: number
  radius?: number
  heightScale?: number
  continentFrequency?: number
  volcanoFrequency?: number
  volcanoMix?: number
}

export function createIoBody(controls: IoSurfaceControls = {}): CelestialBody {
  const body = new CelestialBody({
    name: '木卫一',
    radius: controls.radius ?? IO_DEFAULTS.radius,
    heightScale: controls.heightScale ?? IO_DEFAULTS.heightScale,
    seed: controls.seed ?? IO_DEFAULTS.seed,
    bodyKind: 'NATURAL',
  })
  body.surface = 'IO'
  body.continentFrequency = controls.continentFrequency ?? IO_DEFAULTS.continentFrequency
  body.volcanoFrequency = controls.volcanoFrequency ?? IO_DEFAULTS.volcanoFrequency
  body.volcanoMix = controls.volcanoMix ?? IO_DEFAULTS.volcanoMix
  return body
}
