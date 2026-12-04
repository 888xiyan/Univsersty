import { Quat, Vec3 } from '../core/math64'

export type ProbeRole = 'gear' | 'nose' | 'tail' | 'wing' | 'wheel'

export interface ContactProbe {
  role: ProbeRole
  local: Vec3
}

/** 盒子载具的 8 个接触点：四只脚垫、机头、机尾、两侧翼尖。 */
export function boxProbes(half: Vec3): ContactProbe[] {
  const y = -half.y
  return [
    { role: 'gear', local: new Vec3(-half.x, y, -half.z) },
    { role: 'gear', local: new Vec3(half.x, y, -half.z) },
    { role: 'gear', local: new Vec3(-half.x, y, half.z) },
    { role: 'gear', local: new Vec3(half.x, y, half.z) },
    { role: 'nose', local: new Vec3(0, 0, -half.z) },
    { role: 'tail', local: new Vec3(0, 0, half.z) },
    { role: 'wing', local: new Vec3(-half.x, 0, 0) },
    { role: 'wing', local: new Vec3(half.x, 0, 0) },
  ]
}

export function probeWorld(origin: Vec3, rotation: Quat, probe: ContactProbe): Vec3 {
  return origin.add(rotation.rotate(probe.local))
}
