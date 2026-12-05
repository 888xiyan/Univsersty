import { GAME_CONFIG } from '../GameConfig'
import { buildDebugBundle, rememberConsoleLine } from './debugBundle'

const ISSUE_URL = 'https://github.com/888xiyan/Univsersty/issues/new'

export function installConsoleTrace(): { lines: string[]; dispose(): void } {
  const lines: string[] = []
  const methods = ['log', 'info', 'warn', 'error'] as const
  const originals = methods.map((name) => console[name].bind(console))
  methods.forEach((name, index) => {
    console[name] = ((...args: unknown[]) => {
      rememberConsoleLine(lines, `[${name}] ${args.map(formatArg).join(' ')}`)
      originals[index]!(...args)
    }) as (typeof console)[typeof name]
  })
  return {
    lines,
    dispose() {
      methods.forEach((name, index) => {
        console[name] = originals[index] as (typeof console)[typeof name]
      })
    },
  }
}

export class FeedbackPanel {
  readonly root: HTMLElement
  isOpen = false
  private readonly type: HTMLSelectElement
  private readonly summary: HTMLTextAreaElement
  private readonly steps: HTMLTextAreaElement

  constructor(
    parent: HTMLElement,
    private readonly context: () => {
      renderer: string
      fps: number
      position: [number, number, number]
      parents: string[]
      consoleLines: readonly string[]
      leaves?: number
      voxelStage?: string | null
      blockSize?: number
      visual?: Record<string, unknown>
      materialStrategy?: string
    },
  ) {
    this.root = document.createElement('form')
    this.root.className = 'feedback'
    this.root.hidden = true
    this.root.innerHTML = `
      <h2>反馈问题</h2>
      <label>类型<select name="type"><option>Bug</option><option>手感</option><option>建议</option></select></label>
      <label>简述<textarea name="summary" rows="2"></textarea></label>
      <label>复现步骤<textarea name="steps" rows="4"></textarea></label>
      <div class="boot-actions">
        <button type="button" data-bundle>导出 debug-bundle.json</button>
        <a href="${ISSUE_URL}" target="_blank" rel="noreferrer">打开 Issue</a>
        <button type="button" data-close>关闭</button>
      </div>
    `
    this.type = this.root.querySelector('select')!
    this.summary = this.root.querySelector('textarea[name="summary"]')!
    this.steps = this.root.querySelector('textarea[name="steps"]')!
    this.root.querySelector('[data-bundle]')?.addEventListener('click', () => this.download())
    this.root.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    parent.append(this.root)
  }

  toggle(): void {
    this.isOpen = !this.isOpen
    this.root.hidden = !this.isOpen
  }

  close(): void {
    this.isOpen = false
    this.root.hidden = true
  }

  dispose(): void {
    this.root.remove()
  }

  private download(): void {
    const live = this.context()
    const bundle = buildDebugBundle({
      version: GAME_CONFIG.version,
      channel: GAME_CONFIG.channel,
      renderer: live.renderer,
      fps: live.fps,
      consoleLines: live.consoleLines,
      position: live.position,
      parents: live.parents,
      leaves: live.leaves,
      voxelStage: live.voxelStage,
      blockSize: live.blockSize,
      visual: live.visual,
      materialStrategy: live.materialStrategy,
      note: { type: this.type.value, summary: this.summary.value, steps: this.steps.value },
    })
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'debug-bundle.json'
    link.click()
    URL.revokeObjectURL(url)
  }
}

function formatArg(value: unknown): string {
  if (typeof value === 'string') return value
  if (value instanceof Error) return value.stack || value.message
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}
