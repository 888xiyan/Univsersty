export interface StageSettings {
  volume: number
  muted: boolean
  jupiter: boolean
  haze: boolean
}

export const STAGE_SETTINGS_KEY = 'univsersty:alpha8:settings'
export const OPENING_KEY = 'univsersty:alpha8:opening'

const DEFAULTS: StageSettings = { volume: 0.7, muted: false, jupiter: true, haze: true }

export function readStageSettings(store: { getItem(key: string): string | null }): StageSettings {
  const raw = store.getItem(STAGE_SETTINGS_KEY)
  if (!raw) return { ...DEFAULTS }
  try {
    const parsed = JSON.parse(raw) as Partial<StageSettings>
    return {
      volume: clampVolume(parsed.volume),
      muted: parsed.muted === true,
      jupiter: parsed.jupiter !== false,
      haze: parsed.haze !== false,
    }
  } catch {
    return { ...DEFAULTS }
  }
}

export function writeStageSettings(store: { setItem(key: string, value: string): void }, settings: StageSettings): void {
  store.setItem(
    STAGE_SETTINGS_KEY,
    JSON.stringify({
      volume: clampVolume(settings.volume),
      muted: settings.muted,
      jupiter: settings.jupiter,
      haze: settings.haze,
    }),
  )
}

export function clampVolume(value: unknown): number {
  const number = typeof value === 'number' ? value : 0.7
  if (!Number.isFinite(number)) return 0.7
  return Math.min(1, Math.max(0, number))
}
