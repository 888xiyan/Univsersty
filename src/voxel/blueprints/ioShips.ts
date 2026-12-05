/** 坠毁母舰。顶面留矩形舱门，碰撞以后再补，现在只保证轮廓上有缺口。 */
export const MOTHERSHIP_BLUEPRINT = {
  blueprintId: 'ship_io_mothership_wreck_v1',
  scaleClass: 'REGULAR',
  seed: 18_216_011,
  generatorVersion: '1.0',
  rootBox: {
    role: 'HULL_CORE',
    size: [10, 5, 18],
    door: { face: '+y', u0: 0.35, v0: 0.55, u1: 0.65, v1: 0.85 },
    children: [
      { role: 'COCKPIT', offset: [3, 5, 13], size: [4, 2, 4] },
      { role: 'ENGINE', offset: [2, 1, -3], size: [6, 3, 3] },
    ],
  },
} as const

/** 逃生舱。REGULAR 白膜槽，精模仍缺。开场站在它旁边。 */
export const ESCAPE_POD_BLUEPRINT = {
  blueprintId: 'ship_escape_pod',
  scaleClass: 'REGULAR',
  seed: 2_184_001,
  generatorVersion: '1.0',
  rootBox: {
    role: 'HULL_CORE',
    size: [4, 3, 6],
    door: { face: '+y', u0: 0.25, v0: 0.35, u1: 0.75, v1: 0.7 },
    children: [{ role: 'COCKPIT', offset: [1, 3, 4], size: [2, 1, 2] }],
  },
} as const

/** 侦查艇。结构对齐 PRD 的 scout 盒子树，尺度保持 REGULAR。 */
export const SCOUT_BLUEPRINT = {
  blueprintId: 'ship_io_scout_v1',
  scaleClass: 'REGULAR',
  seed: 8_472_910,
  generatorVersion: '1.0',
  rootBox: {
    role: 'HULL_CORE',
    size: [7, 4, 15],
    door: { face: '+y', u0: 0.28, v0: 0.35, u1: 0.72, v1: 0.62 },
    children: [
      { role: 'COCKPIT', offset: [2, 4, 11], size: [3, 2, 3] },
      {
        role: 'CARGO_BAY',
        offset: [1, 0, 3],
        size: [5, 3, 6],
        isSubContainer: true,
      },
    ],
  },
} as const
