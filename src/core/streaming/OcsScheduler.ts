/** 卸载半径比加载半径大一圈，避免在边界上来回加载。 */
export const OCS_UNLOAD_FACTOR = 1.2

export function unloadRadius(loadRadius: number): number {
  return loadRadius * OCS_UNLOAD_FACTOR
}

/**
 * 迟滞加载。`resident` 是上一帧这块内容在不在内存里。
 * 进入加载半径才装入，退出卸载半径才卸下。
 */
export function ocsTransition(distance: number, loadRadius: number, resident: boolean): 'load' | 'unload' | 'keep' {
  if (!resident && distance < loadRadius) return 'load'
  if (resident && distance > unloadRadius(loadRadius)) return 'unload'
  return 'keep'
}
