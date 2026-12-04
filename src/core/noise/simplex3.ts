const F3 = 1 / 3
const G3 = 1 / 6

const GRAD3: ReadonlyArray<readonly [number, number, number]> = [
  [1, 1, 0],
  [-1, 1, 0],
  [1, -1, 0],
  [-1, -1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 1],
  [0, -1, 1],
  [0, 1, -1],
  [0, -1, -1],
]

const permCache = new Map<number, Uint8Array>()

function permutation(seed: number): Uint8Array {
  const key = seed >>> 0
  const cached = permCache.get(key)
  if (cached) return cached

  const source = new Uint8Array(256)
  for (let i = 0; i < 256; i++) source[i] = i
  let state = key || 1
  for (let i = 255; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const j = state % (i + 1)
    const tmp = source[i]!
    source[i] = source[j]!
    source[j] = tmp
  }
  const perm = new Uint8Array(512)
  for (let i = 0; i < 512; i++) perm[i] = source[i & 255]!
  permCache.set(key, perm)
  return perm
}

/** 种子化 3D Simplex，输出大致在 [-1, 1]。同一种子跨主线程与 Worker 结果一致。 */
export function simplex3(x: number, y: number, z: number, seed = 0): number {
  const perm = permutation(seed)
  const s = (x + y + z) * F3
  const i = Math.floor(x + s)
  const j = Math.floor(y + s)
  const k = Math.floor(z + s)
  const t = (i + j + k) * G3
  const x0 = x - (i - t)
  const y0 = y - (j - t)
  const z0 = z - (k - t)

  let i1: number
  let j1: number
  let k1: number
  let i2: number
  let j2: number
  let k2: number
  if (x0 >= y0) {
    if (y0 >= z0) {
      i1 = 1
      j1 = 0
      k1 = 0
      i2 = 1
      j2 = 1
      k2 = 0
    } else if (x0 >= z0) {
      i1 = 1
      j1 = 0
      k1 = 0
      i2 = 1
      j2 = 0
      k2 = 1
    } else {
      i1 = 0
      j1 = 0
      k1 = 1
      i2 = 1
      j2 = 0
      k2 = 1
    }
  } else if (y0 < z0) {
    i1 = 0
    j1 = 0
    k1 = 1
    i2 = 0
    j2 = 1
    k2 = 1
  } else if (x0 < z0) {
    i1 = 0
    j1 = 1
    k1 = 0
    i2 = 0
    j2 = 1
    k2 = 1
  } else {
    i1 = 0
    j1 = 1
    k1 = 0
    i2 = 1
    j2 = 1
    k2 = 0
  }

  const x1 = x0 - i1 + G3
  const y1 = y0 - j1 + G3
  const z1 = z0 - k1 + G3
  const x2 = x0 - i2 + 2 * G3
  const y2 = y0 - j2 + 2 * G3
  const z2 = z0 - k2 + 2 * G3
  const x3 = x0 - 1 + 3 * G3
  const y3 = y0 - 1 + 3 * G3
  const z3 = z0 - 1 + 3 * G3

  const ii = i & 255
  const jj = j & 255
  const kk = k & 255
  const gi0 = perm[ii + perm[jj + perm[kk]!]!]! % 12
  const gi1 = perm[ii + i1 + perm[jj + j1 + perm[kk + k1]!]!]! % 12
  const gi2 = perm[ii + i2 + perm[jj + j2 + perm[kk + k2]!]!]! % 12
  const gi3 = perm[ii + 1 + perm[jj + 1 + perm[kk + 1]!]!]! % 12

  const n0 = corner(gi0, x0, y0, z0)
  const n1 = corner(gi1, x1, y1, z1)
  const n2 = corner(gi2, x2, y2, z2)
  const n3 = corner(gi3, x3, y3, z3)
  return 32 * (n0 + n1 + n2 + n3)
}

function corner(gi: number, x: number, y: number, z: number): number {
  let t = 0.6 - x * x - y * y - z * z
  if (t < 0) return 0
  t *= t
  const g = GRAD3[gi]!
  return t * t * (g[0] * x + g[1] * y + g[2] * z)
}
