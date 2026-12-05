export interface ProtagonistQuery {
  record: boolean
  replayId: string | null
  roundId: string
  trial: number
  route: string | null
  label: string
}

export function parseProtagonistQuery(search: string): ProtagonistQuery | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const replayId = params.get('protagonistReplay')
  const record = params.get('protagonistLog') === '1'
  if (!record && !replayId) return null
  const roundId = params.get('round') || (record ? 'manual' : 'replay')
  const trialRaw = Number(params.get('trial') ?? '1')
  const trial = Number.isFinite(trialRaw) && trialRaw > 0 ? Math.floor(trialRaw) : 1
  const route = params.get('route')
  const label = params.get('label') || roundId
  return { record, replayId, roundId, trial, route, label }
}
