import { ProtagonistSessionLog } from './ProtagonistSessionLog'

const SEGMENTS = ['standard-A1', 'standard-A2', 'standard-A3', 'standard-A4', 'standard-A5', 'steep-B1', 'steep-B2', 'steep-B3']

export class ProtagonistLogPanel {
  readonly root: HTMLElement
  private readonly status: HTMLElement
  private readonly note: HTMLElement
  private readonly canvas: HTMLCanvasElement
  private readonly stopButton: HTMLButtonElement

  constructor(
    parent: HTMLElement,
    private readonly actions: {
      onStart: () => void
      onStop: () => void
      onSegment: (name: string) => void
    },
  ) {
    this.root = document.createElement('section')
    this.root.className = 'protagonist-log'
    this.root.innerHTML = `
      <header><strong>步行日志</strong></header>
      <p data-status>未录制</p>
      <canvas data-gaps width="280" height="36"></canvas>
      <div class="boot-actions">
        <button type="button" data-start>开始</button>
        <button type="button" data-stop>结束并下载</button>
      </div>
      <div class="protagonist-segments"></div>
      <p class="visual-telemetry-hint" data-note>M 标记穿模。F8 开关本面板。</p>
    `
    this.status = this.root.querySelector('[data-status]')!
    this.note = this.root.querySelector('[data-note]')!
    this.canvas = this.root.querySelector('[data-gaps]')!
    this.stopButton = this.root.querySelector('[data-stop]')!
    this.root.querySelector('[data-start]')?.addEventListener('click', () => this.actions.onStart())
    this.stopButton.addEventListener('click', () => this.actions.onStop())
    const segments = this.root.querySelector('.protagonist-segments')!
    for (const name of SEGMENTS) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = name.split('-')[1] ?? name
      button.title = name
      button.addEventListener('click', () => this.actions.onSegment(name))
      segments.append(button)
    }
    parent.append(this.root)
  }

  sync(log: ProtagonistSessionLog, replayId: string | null): void {
    const gap = log.lastGap
    const gapText = gap === null ? '—' : `${gap.toFixed(3)} m`
    if (replayId) this.status.textContent = `回放 ${replayId}`
    else if (log.active) this.status.textContent = `录制中 · ${log.frameCount} 帧 · gap ${gapText}`
    else if (log.finished) this.status.textContent = `已结束 · ${log.frameCount} 帧`
    else this.status.textContent = '未录制'
    this.root.dataset.protagonist = log.active ? 'recording' : replayId ? 'replay' : 'idle'
    this.root.dataset.frames = String(log.frameCount)
    this.draw(log.recentGaps())
  }

  setNote(text: string): void {
    this.note.textContent = text
  }

  dispose(): void {
    this.root.remove()
  }

  private draw(gaps: readonly number[]): void {
    const ctx = this.canvas.getContext('2d')
    if (!ctx) return
    const w = this.canvas.width
    const h = this.canvas.height
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#121820'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#3d516c'
    ctx.beginPath()
    ctx.moveTo(0, h / 2)
    ctx.lineTo(w, h / 2)
    ctx.stroke()
    if (gaps.length < 2) return
    ctx.beginPath()
    gaps.forEach((gap, index) => {
      const x = (index / (gaps.length - 1)) * (w - 2) + 1
      const y = h / 2 - Math.max(-0.4, Math.min(0.4, gap)) * (h / 0.8)
      if (index === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    const last = gaps[gaps.length - 1]!
    ctx.strokeStyle = last < -0.15 ? '#ff6b6b' : '#8ecbff'
    ctx.stroke()
  }
}
