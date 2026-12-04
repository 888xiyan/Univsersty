import { hash32, mulberry32 } from '../../core/hash/mulberry32'
import { Vec3 } from '../../core/math64'

export interface OreKind {
  id: string
  name: string
  color: [number, number, number]
}

/** 教程矿石。纯色方块，3–5 种，白膜阶段不使用贴图。 */
export const ORE_CATALOG: readonly OreKind[] = [
  { id: 'sulfur', name: '硫晶', color: [0.95, 0.82, 0.16] },
  { id: 'silicate', name: '硅铁', color: [0.62, 0.64, 0.68] },
  { id: 'basalt', name: '玄武', color: [0.28, 0.27, 0.31] },
  { id: 'frost', name: '霜硫', color: [0.74, 0.88, 0.7] },
  { id: 'ember', name: '余烬晶', color: [0.95, 0.36, 0.12] },
]

export interface OreDeposit {
  id: string
  name: string
  color: [number, number, number]
  layer: number
  direction: [number, number, number]
}

/**
 * 木卫一教程矿。层和种子决定矿种与落点，落在 +Z 着陆点周围，方便俯冲后直接看见。
 */
export function generateOre(ioSeed: number, layer: number): OreDeposit[] {
  const rng = mulberry32(hash32(ioSeed, layer, 0x0e))
  const landing = new Vec3(0, 0, 1)
  const deposits: OreDeposit[] = []
  for (let i = 0; i < 4; i++) {
    const kind = ORE_CATALOG[Math.floor(rng() * ORE_CATALOG.length)] ?? ORE_CATALOG[0]
    // 第 0 块放在着陆相机和母舰之间，俯冲结束后不用转头就能看见。
    const angle = i === 0 ? 0.15 : rng() * Math.PI * 2
    const distance = i === 0 ? 0.002 : 0.0014 + rng() * 0.0018
    const direction = offsetDirection(landing, Math.cos(angle) * distance, Math.sin(angle) * distance)
    deposits.push({
      id: kind.id,
      name: kind.name,
      color: [kind.color[0], kind.color[1], kind.color[2]],
      layer,
      direction: [direction.x, direction.y, direction.z],
    })
  }
  return deposits
}

export function offsetDirection(base: Vec3, eastAngle: number, northAngle: number, out = new Vec3()): Vec3 {
  const up = base.lengthSq() === 0 ? new Vec3(0, 0, 1) : base.normalize()
  const ref = Math.abs(up.y) > 0.9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0)
  const east = up.cross(ref).normalize()
  const north = east.cross(up).normalize()
  out.copy(up).addMut(east.scale(eastAngle)).addMut(north.scale(northAngle))
  const len = out.length()
  if (len === 0) return out.set(0, 0, 1)
  return out.scaleMut(1 / len)
}
