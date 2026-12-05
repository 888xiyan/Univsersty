import { Vec3 } from '../../core/math64'
import { columnSeparation } from '../../physics/ColumnContact'

/** 第三人称目标点：人物脚下抬 2 米，再沿背后退 4.5 米。 */
export function desiredThirdPerson(feet: Vec3, up: Vec3, back: Vec3): Vec3 {
  return feet.add(up.scale(2)).add(back.scale(4.5))
}

/**
 * 头到目标点之间，相机不能低于地表，也不能停在体素里。
 * 通不过就沿这段往头的方向收回。
 */
export function clampSpringArm(
  head: Vec3,
  desired: Vec3,
  planet: Vec3,
  heightAt: (dir: Vec3) => number,
  blocked: (point: Vec3) => boolean,
  clearance = 0.25,
  surfaceRadius = 0,
): Vec3 {
  const ok = (point: Vec3) => {
    const offset = point.sub(planet)
    const length = offset.length()
    if (length === 0) return false
    if (length < heightAt(offset.scale(1 / length)) + clearance) return false
    if (surfaceRadius > 0 && columnSeparation(point, planet, surfaceRadius, heightAt, clearance).depth > 1e-3) return false
    return !blocked(point)
  }
  if (ok(desired) && segmentClear(head, desired, ok)) return desired
  let near = 0
  let far = 1
  for (let step = 0; step < 12; step++) {
    const mid = (near + far) / 2
    const point = lerp(head, desired, mid)
    if (ok(point) && segmentClear(head, point, ok)) near = mid
    else far = mid
  }
  return lerp(head, desired, near)
}

function segmentClear(from: Vec3, to: Vec3, ok: (point: Vec3) => boolean): boolean {
  for (let step = 1; step <= 6; step++) {
    if (!ok(lerp(from, to, step / 6))) return false
  }
  return true
}

function lerp(from: Vec3, to: Vec3, t: number): Vec3 {
  return from.add(to.sub(from).scale(t))
}
