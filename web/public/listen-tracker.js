import { post, tell } from './ui.js'

export function createListenTracker(setup) {
  let session
  let clock = 0

  return {
    reset() {
      session = undefined
    },
    playing(track) {
      if (!setup.scrobbling || !track) return
      clock = performance.now()
      if (session?.trackId === track.id) return
      session = {
        id: crypto.randomUUID(),
        trackId: track.id,
        startedAt: Date.now(),
        playedSeconds: 0,
        submitted: false,
      }
      void post('/listen', { ...session, nowPlaying: true }).catch(error =>
        tell(error.message),
      )
    },
    tick(track, playing) {
      if (!session || !track) return
      const now = performance.now()
      if (playing) session.playedSeconds += Math.max(0, (now - clock) / 1000)
      clock = now
      if (
        session.submitted ||
        !(track.duration > 30) ||
        session.playedSeconds < Math.min(track.duration / 2, 240)
      )
        return
      const pending = session
      pending.submitted = true
      void post('/listen', pending).catch(() => {
        pending.submitted = false
      })
    },
  }
}
