export type NetworkMode = 'offline' | 'online'

/** 试验机固定离线。在线写入留到体验服。 */
export function defaultNetworkMode(): NetworkMode {
  return 'offline'
}

export function allowOnlineWrite(mode: NetworkMode): boolean {
  return mode === 'online'
}
