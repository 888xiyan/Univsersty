import { plotStorageKey } from '../voxel/BuildPlot'
import { normalizeLoadout } from './boot/LoadoutState'

export interface ProgressSave {
  version: 1
  repair: number
  collected: string[]
  feet: [number, number, number] | null
  walking: boolean
}

export interface SessionManifest {
  reset: boolean
  loadout: string[]
}

export interface SaveStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const MANIFEST_KEY = 'univsersty:alpha3:manifest'

export function progressKey(seed: number): string {
  return `univsersty:alpha3:progress:${seed}`
}

export function loadProgress(store: SaveStore, seed: number): ProgressSave {
  const raw = store.getItem(progressKey(seed))
  if (!raw) return { version: 1, repair: 0, collected: [], feet: null, walking: false }
  try {
    const parsed = JSON.parse(raw) as Partial<ProgressSave>
    if (parsed.version !== 1) return { version: 1, repair: 0, collected: [], feet: null, walking: false }
    return {
      version: 1,
      repair: typeof parsed.repair === 'number' ? parsed.repair : 0,
      collected: Array.isArray(parsed.collected) ? parsed.collected.filter((id) => typeof id === 'string') : [],
      feet: Array.isArray(parsed.feet) && parsed.feet.length === 3 ? [Number(parsed.feet[0]), Number(parsed.feet[1]), Number(parsed.feet[2])] : null,
      walking: parsed.walking === true,
    }
  } catch {
    return { version: 1, repair: 0, collected: [], feet: null, walking: false }
  }
}

export function saveProgress(store: SaveStore, seed: number, progress: ProgressSave): void {
  store.setItem(progressKey(seed), JSON.stringify(progress))
}

export function clearIoSave(store: SaveStore, seed: number): void {
  store.removeItem(progressKey(seed))
  store.removeItem(plotStorageKey(seed))
}

export function repairFromCollected(count: number): number {
  return Math.min(100, Math.max(0, count) * 10)
}

export function readManifest(raw: string | null): SessionManifest | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<SessionManifest>
    return { reset: parsed.reset === true, loadout: normalizeLoadout(parsed.loadout ?? []) }
  } catch {
    return null
  }
}

export function writeManifest(store: SaveStore, manifest: SessionManifest): void {
  store.setItem(MANIFEST_KEY, JSON.stringify({ reset: manifest.reset, loadout: normalizeLoadout(manifest.loadout) }))
}

export function manifestKey(): string {
  return MANIFEST_KEY
}
