import { Vec3 } from '../../core/math64'

/** 开普勒六根数。位置由时刻 T 直接算出，不靠速度积分。 */
export interface KeplerElements {
  semiMajor: number
  eccentricity: number
  inclination: number
  ascendingNode: number
  argPeriapsis: number
  meanAnomaly0: number
  epoch: number
  meanMotion: number
}

/** 椭圆开普勒方程，牛顿迭代 4 次。正圆时偏近点角等于平近点角。 */
export function eccentricAnomaly(meanAnomaly: number, eccentricity: number): number {
  if (eccentricity < 1e-8) return meanAnomaly
  let eccentric = meanAnomaly
  for (let step = 0; step < 4; step++) {
    const residual = eccentric - eccentricity * Math.sin(eccentric) - meanAnomaly
    const slope = 1 - eccentricity * Math.cos(eccentric)
    eccentric -= residual / slope
  }
  return eccentric
}

/** 相对中心天体的位置。同一 T 重复调用结果相同。 */
export function keplerPosition(elements: KeplerElements, time: number): Vec3 {
  const mean = elements.meanAnomaly0 + elements.meanMotion * (time - elements.epoch)
  const eccentric = eccentricAnomaly(mean, elements.eccentricity)
  const cosE = Math.cos(eccentric)
  const sinE = Math.sin(eccentric)
  const xOrb = elements.semiMajor * (cosE - elements.eccentricity)
  const yOrb = elements.semiMajor * Math.sqrt(Math.max(0, 1 - elements.eccentricity * elements.eccentricity)) * sinE

  const cosO = Math.cos(elements.ascendingNode)
  const sinO = Math.sin(elements.ascendingNode)
  const cosI = Math.cos(elements.inclination)
  const sinI = Math.sin(elements.inclination)
  const cosW = Math.cos(elements.argPeriapsis)
  const sinW = Math.sin(elements.argPeriapsis)

  const x = (cosO * cosW - sinO * sinW * cosI) * xOrb + (-cosO * sinW - sinO * cosW * cosI) * yOrb
  const y = (sinO * cosW + cosO * sinW * cosI) * xOrb + (-sinO * sinW + cosO * cosW * cosI) * yOrb
  const z = sinW * sinI * xOrb + cosW * sinI * yOrb
  return new Vec3(x, y, z)
}
