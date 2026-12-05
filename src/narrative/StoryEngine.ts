import { parseStoryHtml, type StoryNode } from './parseStoryHtml'
import { StoryError } from './StoryError'
import type { StoryRegistry } from './StoryRegistry'

export type StoryLine =
  | { type: 'narrator'; speaker: string; text: string }
  | { type: 'objective'; text: string }
  | { type: 'camera'; mode: string; targetBox: string | null }
  | { type: 'box-action'; box: string; action: string }
  | { type: 'wait'; sec: number }

type StoryCommand = (node: StoryNode, registry: StoryRegistry) => StoryLine[]

/** 白名单标签到引擎调用。未知标签在加载时就已经拒绝。 */
export class CommandRegistry {
  private readonly handlers = new Map<string, StoryCommand>()

  register(tag: string, command: StoryCommand): void {
    this.handlers.set(tag, command)
  }

  get(tag: string): StoryCommand | undefined {
    return this.handlers.get(tag)
  }
}

interface WhenRuntime {
  box: string
  event: string
  once: boolean
  node: StoryNode
  started: boolean
  done: boolean
  cursor: number
  seenAtStart: Map<string, number>
}

/**
 * 顺序协程。`signal` 推进当前 `<when>`，碰到还没满足的 `<wait-for>` 就挂起。
 * 脚本只通过 storyId 找盒子。
 */
export class StoryEngine {
  readonly slots: StoryNode[] = []
  readonly timelines: StoryNode[] = []
  private readonly whens: WhenRuntime[] = []
  private readonly counts = new Map<string, number>()
  private storyId = ''

  constructor(
    private readonly registry: StoryRegistry,
    private readonly commands = defaultCommands(),
  ) {}

  get id(): string {
    return this.storyId
  }

  load(html: string): void {
    const root = parseStoryHtml(html)
    this.storyId = root.attrs.id ?? ''
    if (!this.storyId) throw new StoryError('story 缺少 id')
    this.slots.length = 0
    this.timelines.length = 0
    this.whens.length = 0
    for (const child of root.children) {
      if (child.tag === 'slot') this.slots.push(child)
      else if (child.tag === 'timeline') this.timelines.push(child)
      else if (child.tag === 'when') this.whens.push(compileWhen(child))
    }
  }

  /** 母舰坠落这类时间线一次性播完。wait 只记时长，由场景自己停住镜头。 */
  play(id: string): StoryLine[] {
    const timeline = this.timelines.find((node) => node.attrs.id === id)
    if (!timeline) throw new StoryError(`unknown timeline: ${id}`)
    const lines: StoryLine[] = []
    for (const node of timeline.children) {
      const handler = this.commands.get(node.tag)
      if (!handler) throw new StoryError(`未知标签: ${node.tag}`)
      lines.push(...handler(node, this.registry))
    }
    return lines
  }

  signal(event: string): StoryLine[] {
    this.counts.set(event, (this.counts.get(event) ?? 0) + 1)
    const lines: StoryLine[] = []
    for (const when of this.whens) {
      if (when.done) {
        if (when.once || event !== when.event) continue
        when.started = false
        when.done = false
        when.cursor = 0
      }
      if (!when.started) {
        if (when.event !== event) continue
        this.registry.resolve(when.box)
        when.started = true
        when.seenAtStart = new Map(this.counts)
      }
      lines.push(...this.advance(when))
    }
    return lines
  }

  private advance(when: WhenRuntime): StoryLine[] {
    const lines: StoryLine[] = []
    const steps = when.node.children
    while (when.cursor < steps.length) {
      const node = steps[when.cursor]!
      if (node.tag === 'wait-for') {
        const name = node.attrs.event
        if (!name) throw new StoryError('wait-for 缺少 event')
        const need = Number(node.attrs.count ?? '1')
        const seen = (this.counts.get(name) ?? 0) - (when.seenAtStart.get(name) ?? 0)
        if (seen < need) return lines
        when.cursor += 1
        continue
      }
      const handler = this.commands.get(node.tag)
      if (!handler) throw new StoryError(`未知标签: ${node.tag}`)
      lines.push(...handler(node, this.registry))
      when.cursor += 1
    }
    when.done = true
    return lines
  }
}

export function defaultCommands(): CommandRegistry {
  const commands = new CommandRegistry()
  commands.register('narrator', (node) => {
    const speaker = node.attrs.speaker ?? ''
    if (!speaker) throw new StoryError('narrator 缺少 speaker')
    if (!node.text) throw new StoryError('narrator 缺少正文')
    return [{ type: 'narrator', speaker, text: node.text }]
  })
  commands.register('objective', (node) => {
    const text = node.attrs.text ?? node.text
    if (!text) throw new StoryError('objective 缺少 text')
    return [{ type: 'objective', text }]
  })
  commands.register('camera', (node, registry) => {
    const targetBox = node.attrs['target-box'] ?? null
    if (targetBox) registry.resolve(targetBox)
    return [{ type: 'camera', mode: node.attrs.mode ?? 'cut', targetBox }]
  })
  commands.register('box-action', (node, registry) => {
    const id = node.attrs.box ?? ''
    const binding = registry.resolve(id)
    return [{ type: 'box-action', box: binding.storyId, action: node.attrs.type ?? 'hold' }]
  })
  commands.register('wait', (node) => [{ type: 'wait', sec: Number(node.attrs.sec ?? '0') }])
  commands.register('wait-for', () => [])
  return commands
}

function compileWhen(node: StoryNode): WhenRuntime {
  const box = node.attrs.box ?? ''
  const event = node.attrs.event ?? ''
  if (!box || !event) throw new StoryError('when 缺少 box 或 event')
  return {
    box,
    event,
    once: node.attrs.once !== 'false',
    node,
    started: false,
    done: false,
    cursor: 0,
    seenAtStart: new Map(),
  }
}
