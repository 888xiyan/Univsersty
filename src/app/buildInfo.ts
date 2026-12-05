export interface BuildInfo {
  name: 'univsersty'
  version: string
  channel: string
  sha: string
  builtAt: string
}

export function buildInfoPayload(version: string, sha: string, builtAt: string, channel = 'alpha'): BuildInfo {
  return {
    name: 'univsersty',
    version,
    channel,
    sha: sha || 'unknown',
    builtAt,
  }
}
