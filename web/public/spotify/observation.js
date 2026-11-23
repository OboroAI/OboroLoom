// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
function repeatedTrack(session, elapsed, duration) {
  return (
    session.started &&
    duration > 0 &&
    session.lastElapsed >= duration - 2 &&
    elapsed < 2 &&
    Date.now() > (session.seekingUntil || 0)
  )
}

// The SDK may report a relinked track, a repeat, a device transfer, or a paused
// state before playback begins. Only a confirmed session can produce an end.
export function playbackObservation(session, state) {
  if (!state) return { action: session.started ? 'device_lost' : 'ignore' }
  const track = state.track_window?.current_track
  if (track?.uri !== session.uri && track?.linked_from?.uri !== session.uri)
    return { action: session.started ? 'end_and_pause' : 'ignore' }
  if (!session.commandAccepted) return { action: 'ignore' }

  const elapsed = Math.max(0, (state.position || 0) / 1000)
  const duration = Math.max(0, (state.duration || 0) / 1000)
  if (repeatedTrack(session, elapsed, duration))
    return { action: 'end_and_pause' }

  const atEnd = elapsed === 0 || (duration > 0 && elapsed >= duration - 0.5)
  return {
    action: 'progress',
    elapsed,
    duration,
    paused: state.paused,
    ended: !session.userPaused && atEnd,
  }
}
