export function observeSearch(onProgress, signal) {
  const started = performance.now()
  let stage,
    stageStart = started
  const stageMs = {}
  return {
    progress(next, message, completed = 0, total = 1) {
      signal?.throwIfAborted()
      if (stage !== next) {
        const now = performance.now()
        if (stage) stageMs[stage] = now - stageStart
        stageStart = now
        stage = next
      }
      onProgress?.({ stage, message, completed, total })
    },
    timing() {
      const now = performance.now()
      return {
        elapsedMs: now - started,
        stageMs: { ...stageMs, [stage]: now - stageStart },
      }
    },
  }
}
