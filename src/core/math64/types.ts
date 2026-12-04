import type { Vec3 } from './Vec3'

/** 逻辑层宇宙坐标。禁止与 THREE.Vector3 混用。 */
export type GlobalPosition = { readonly __brand: 'GlobalPosition' } & Vec3

/** 容器局部坐标。 */
export type LocalPosition = Vec3

export function asGlobal(v: Vec3): GlobalPosition {
  return v as GlobalPosition
}
