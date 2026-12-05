import { StoryRegistry, type StoryBinding, type StoryKind } from './StoryRegistry'
import { StoryError } from './StoryError'

export interface BindingStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** 木卫一和工程沙盒共用。剧情模式改名后写回这里。 */
export const STORY_BINDING_KEY = 'univsersty:alpha7:story-bindings'

/**
 * 开场就占好的四个名字。逃生舱只有蓝图槽，没有模型。
 * 字段与 `public/assets/narrative/story/opening-slots.json` 对齐。
 */
export const IO_STORY_DEFAULTS: readonly StoryBinding[] = [
  { storyId: 'Io_Surface', containerId: 'io-surface', kind: 'anchor' },
  { storyId: 'Mothership', containerId: 'mothership', kind: 'ship' },
  { storyId: 'Scout_Io', containerId: 'scout', kind: 'ship' },
  { storyId: 'Escape_Pod', containerId: 'escape-pod-slot', kind: 'ship' },
  { storyId: 'Jupiter_Sky', containerId: 'jupiter-sky', kind: 'anchor' },
]

export function saveBindings(store: BindingStore, bindings: readonly StoryBinding[]): void {
  store.setItem(STORY_BINDING_KEY, JSON.stringify({ version: 1, bindings }))
}

export function loadBindings(store: BindingStore): StoryBinding[] {
  const raw = store.getItem(STORY_BINDING_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as { version?: number; bindings?: StoryBinding[] }
    if (parsed.version !== 1 || !Array.isArray(parsed.bindings)) return []
    return parsed.bindings.filter((row) => row && typeof row.storyId === 'string' && typeof row.containerId === 'string')
  } catch {
    return []
  }
}

export function restoreRegistry(store: BindingStore): StoryRegistry {
  const registry = new StoryRegistry()
  const saved = loadBindings(store)
  const rows = saved.length > 0 ? [...saved] : [...IO_STORY_DEFAULTS]
  for (const row of rows) registry.bind(row.storyId, row.containerId, row.kind)
  let dirty = saved.length === 0
  for (const row of IO_STORY_DEFAULTS) {
    if (registry.list().some((binding) => binding.storyId === row.storyId)) continue
    registry.bind(row.storyId, row.containerId, row.kind)
    dirty = true
  }
  if (dirty) saveBindings(store, registry.list())
  return registry
}

export function bindNamed(registry: StoryRegistry, storyId: string, containerId: string, kind: StoryKind): void {
  if (registry.list().some((row) => row.storyId === storyId)) registry.unbind(storyId)
  try {
    registry.bind(storyId, containerId, kind)
  } catch (error) {
    if (error instanceof StoryError) throw error
    throw new StoryError('命名失败')
  }
}
