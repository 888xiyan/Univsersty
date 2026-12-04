export interface LoadoutEntry {
  id: string
  title: string
  category: 'SHIP'
  source: 'L1'
}

/** L1 内置白膜。L2 本地库在体验服才接 IndexedDB。 */
export const L1_LOADOUT: readonly LoadoutEntry[] = [
  { id: 'ship_io_mothership_wreck_v1', title: '坠毁母舰', category: 'SHIP', source: 'L1' },
  { id: 'ship_io_scout_v1', title: '侦查艇', category: 'SHIP', source: 'L1' },
]

const KNOWN = new Set(L1_LOADOUT.map((entry) => entry.id))

export function normalizeLoadout(ids: readonly string[]): string[] {
  const picked = ids.filter((id, index) => KNOWN.has(id) && ids.indexOf(id) === index)
  if (picked.length === 0) return L1_LOADOUT.map((entry) => entry.id)
  return picked
}
