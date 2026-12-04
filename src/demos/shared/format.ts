import type { Vec3 } from '../../core/math64'

export function fmt(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return String(value)
  const abs = Math.abs(value)
  if (abs !== 0 && (abs >= 1e6 || abs < 1e-3)) return value.toExponential(3)
  return value.toFixed(digits)
}

export function fmtVec(value: Vec3, digits = 2): string {
  return `(${fmt(value.x, digits)}, ${fmt(value.y, digits)}, ${fmt(value.z, digits)})`
}
