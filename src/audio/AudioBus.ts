import { clampVolume, readStageSettings, writeStageSettings, type StageSettings } from '../app/stageSettings'

interface Store {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Io 与 Boot 共用的音量总线。循环轨淡入，短效果音不互相打断。 */
export class AudioBus {
  settings: StageSettings
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private loopGain: GainNode | null = null
  private loopSource: AudioBufferSourceNode | null = null
  private loopUrl = ''
  private readonly buffers = new Map<string, AudioBuffer>()
  private readonly onPointer = () => {
    void this.context?.resume()
    if (this.loopUrl) void this.playLoop(this.loopUrl)
  }

  constructor(private readonly store: Store) {
    this.settings = readStageSettings(store)
    if (typeof window !== 'undefined') window.addEventListener('pointerdown', this.onPointer)
  }

  setVolume(volume: number): void {
    this.settings.volume = clampVolume(volume)
    this.applyGain()
    this.persist()
  }

  setMuted(muted: boolean): void {
    this.settings.muted = muted
    this.applyGain()
    this.persist()
  }

  async playLoop(url: string): Promise<void> {
    this.loopUrl = url
    const ctx = this.ensure()
    if (!ctx) return
    const buffer = await this.load(url)
    if (!buffer || this.loopUrl !== url) return
    this.loopSource?.stop()
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.connect(this.loopGain!)
    source.start()
    this.loopSource = source
    this.fadeIn()
  }

  async playSfx(url: string): Promise<void> {
    const ctx = this.ensure()
    if (!ctx || this.settings.muted || this.settings.volume <= 0) return
    const buffer = await this.load(url)
    if (!buffer) return
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    gain.gain.value = this.settings.volume * 0.85
    source.buffer = buffer
    source.connect(gain)
    gain.connect(this.master!)
    source.start()
  }

  dispose(): void {
    if (typeof window !== 'undefined') window.removeEventListener('pointerdown', this.onPointer)
    this.loopSource?.stop()
    void this.context?.close()
  }

  private persist(): void {
    writeStageSettings(this.store, this.settings)
  }

  private ensure(): AudioContext | null {
    if (this.context) return this.context
    const Ctx = typeof AudioContext !== 'undefined' ? AudioContext : undefined
    if (!Ctx) return null
    this.context = new Ctx()
    this.master = this.context.createGain()
    this.loopGain = this.context.createGain()
    this.loopGain.connect(this.master)
    this.master.connect(this.context.destination)
    this.applyGain()
    return this.context
  }

  private applyGain(): void {
    if (!this.master) return
    this.master.gain.value = this.settings.muted ? 0 : this.settings.volume
  }

  private fadeIn(): void {
    const ctx = this.context
    const gain = this.loopGain
    if (!ctx || !gain) return
    const now = ctx.currentTime
    const target = 1
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(target, now + 1.4)
  }

  private async load(url: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(url)
    if (cached) return cached
    const ctx = this.context
    if (!ctx) return null
    try {
      const response = await fetch(url)
      const encoded = await response.arrayBuffer()
      const buffer = await ctx.decodeAudioData(encoded.slice(0))
      this.buffers.set(url, buffer)
      return buffer
    } catch (error) {
      console.error('音频没有载入', url, error)
      return null
    }
  }
}
