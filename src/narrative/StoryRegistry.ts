import { StoryError } from './StoryError'

/** 剧本作用域内的逻辑名。脚本只写这个名字，不写容器 uuid。 */
export const STORY_ID = /^[a-zA-Z][a-zA-Z0-9_]{2,31}$/

export type StoryKind = 'box' | 'ship' | 'actor' | 'anchor'

export interface StoryBinding {
  storyId: string
  containerId: string
  kind: StoryKind
}

const KINDS = new Set<StoryKind>(['box', 'ship', 'actor', 'anchor'])

/** 当前剧本里 storyId → 容器。同一个 id 不能绑两次。 */
export class StoryRegistry {
  private readonly bindings = new Map<string, StoryBinding>()

  bind(storyId: string, containerId: string, kind: StoryKind): void {
    if (!STORY_ID.test(storyId)) throw new StoryError(`storyId 不合法: ${storyId}`)
    if (!containerId) throw new StoryError('containerId 不能为空')
    if (!KINDS.has(kind)) throw new StoryError(`story 类型不合法: ${kind}`)
    if (this.bindings.has(storyId)) throw new StoryError(`storyId 已占用: ${storyId}`)
    this.bindings.set(storyId, { storyId, containerId, kind })
  }

  unbind(storyId: string): void {
    this.bindings.delete(storyId)
  }

  resolve(storyId: string): StoryBinding {
    const found = this.bindings.get(storyId)
    if (!found) throw new StoryError(`unknown storyId: ${storyId}`)
    return found
  }

  list(): StoryBinding[] {
    return [...this.bindings.values()]
  }
}
