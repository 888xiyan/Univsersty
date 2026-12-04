export function startLoop(frame: (dt: number) => void): () => void {
  let last = performance.now()
  let handle = 0
  let stopped = false
  const tick = (now: number) => {
    if (stopped) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    frame(dt)
    handle = requestAnimationFrame(tick)
  }
  handle = requestAnimationFrame(tick)
  return () => {
    stopped = true
    cancelAnimationFrame(handle)
  }
}
