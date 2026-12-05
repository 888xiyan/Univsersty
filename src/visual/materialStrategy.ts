/** 材质路线 A/B 标注 — 与 exp/tex-* 分支对应，供视觉基准报告分组。 */

export type MaterialStrategyId =
  | 'vertex-color'
  | 'procedural-shader'
  | 'image-pbr'
  | 'canvas-atlas'
  | 'hybrid-legacy-mesh'

export interface MaterialStrategyMeta {
  id: MaterialStrategyId
  label: string
  branch: string
  notes: string
}

export const MATERIAL_STRATEGIES: readonly MaterialStrategyMeta[] = [
  {
    id: 'vertex-color',
    label: 'A · 顶点色体素壳（当前 main）',
    branch: 'main',
    notes: 'MacroSurface 反照率 → 块顶点色；无贴图文件',
  },
  {
    id: 'procedural-shader',
    label: 'B · 程序化 Shader（tri-planar / 噪声 PBR）',
    branch: 'exp/tex-01-triplanar',
    notes: '无 UV；片元里三平面 + fwidth 抗摩尔纹',
  },
  {
    id: 'image-pbr',
    label: 'C · 图像贴图 PBR',
    branch: 'exp/tex-02-atlas 或 manifest',
    notes: 'Poly Haven 等；见贴图与材质规范',
  },
  {
    id: 'canvas-atlas',
    label: 'D · 离屏 Canvas 程序化图集',
    branch: 'exp/tex-03-build-only',
    notes: '启动时生成 CanvasTexture；零网络',
  },
  {
    id: 'hybrid-legacy-mesh',
    label: 'E · 平滑壳 + 近景体素（遗留四叉树）',
    branch: '对比基线（demo）',
    notes: '仅作对照；主路径已 UPD-08 体素',
  },
]

const STORAGE_KEY = 'univsersty:material-strategy'

export function readMaterialStrategy(store: Storage = localStorage): MaterialStrategyId {
  const raw = store.getItem(STORAGE_KEY)
  const ids = new Set(MATERIAL_STRATEGIES.map((s) => s.id))
  if (raw && ids.has(raw as MaterialStrategyId)) return raw as MaterialStrategyId
  return 'vertex-color'
}

export function writeMaterialStrategy(id: MaterialStrategyId, store: Storage = localStorage): void {
  store.setItem(STORAGE_KEY, id)
}

export function metaForStrategy(id: MaterialStrategyId): MaterialStrategyMeta {
  return MATERIAL_STRATEGIES.find((s) => s.id === id) ?? MATERIAL_STRATEGIES[0]!
}