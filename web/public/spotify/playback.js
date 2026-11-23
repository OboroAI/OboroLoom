// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import {
  playbackStartTimeoutMs,
  playbackPollMs,
  seekGraceMs,
} from './constants/client.js'
import { clamp, failure } from './errors.js'
import { playbackObservation } from './observation.js'

export function createSpotifyPlayback({
  device,
  post,
  state,
  emit,
  report,
  onBeforePlay,
  onEnd,
  isDisposed,
  assertAlive,
  onStop,
}) {
  let generation = 0
  let observation = 0
  let session = null
  let ticker = null
  let startTimer = null
  let commands = Promise.resolve()

  const reportPlaybackError = (error, expectedPlayer, expectedGeneration) => {
    if (
      !isDisposed() &&
      device.current() === expectedPlayer &&
      generation === expectedGeneration
    )
      report(error)
    return error
  }

  const clearPlaybackTimers = () => {
    clearInterval(ticker)
    clearTimeout(startTimer)
    ticker = null
    startTimer = null
  }

  const finish = reason => {
    const previous = session
    session = null
    generation += 1
    const finishedGeneration = generation
    observation += 1
    clearPlaybackTimers()
    emit({ paused: true, waiting: false })
    if (previous?.started && !isDisposed())
      onEnd({ reason, track: previous.track })
    return finishedGeneration
  }

  const enqueue = action => {
    commands = commands.catch(() => {}).then(action)
    return commands
  }

  const pauseLocal = (
    expectedPlayer = device.current(),
    expectedGeneration = generation,
  ) =>
    enqueue(async () => {
      if (
        !expectedPlayer ||
        expectedPlayer !== device.current() ||
        expectedGeneration !== generation
      )
        return
      // Null means the account is playing elsewhere. Never issue a remote pause.
      const local = await expectedPlayer.getCurrentState()
      if (
        local &&
        expectedPlayer === device.current() &&
        expectedGeneration === generation
      )
        await expectedPlayer.pause()
    })
  const failSession = (error, shouldPause = true) => {
    const localPlayer = device.current()
    const finishedGeneration = finish('error')
    report(error)
    if (shouldPause)
      pauseLocal(localPlayer, finishedGeneration).catch(error =>
        reportPlaybackError(error, localPlayer, finishedGeneration),
      )
  }

  const isCurrent = attempt => !isDisposed() && attempt === session
  const ownsDevice = (attempt, player) =>
    isCurrent(attempt) && player === device.current()
  const applyObservation = (active, device, update) => {
    if (update.action === 'device_lost') return finish('device_lost')
    if (update.action === 'end_and_pause') {
      const finished = finish('end')
      pauseLocal(device, finished).catch(error =>
        reportPlaybackError(error, device, finished),
      )
      return
    }
    if (update.action !== 'progress') return

    const { elapsed, duration } = update
    active.lastElapsed = elapsed
    if (!update.paused) {
      active.started = true
      clearTimeout(startTimer)
      startTimer = null
      emit({ elapsed, duration, paused: false, waiting: false })
    } else if (active.started) {
      emit({ elapsed, duration, paused: true })
      if (update.ended) finish('end')
    }
  }

  const refresh = async (expectedSession = session) => {
    const localPlayer = device.current()
    if (!expectedSession || !isCurrent(expectedSession) || !localPlayer) return
    const ticket = ++observation
    try {
      // Read current local state instead of trusting a delayed event payload.
      const current = await localPlayer.getCurrentState()
      if (ticket !== observation || !ownsDevice(expectedSession, localPlayer))
        return
      applyObservation(
        expectedSession,
        localPlayer,
        playbackObservation(expectedSession, current),
      )
    } catch (error) {
      if (isCurrent(expectedSession)) failSession(error, false)
    }
  }

  const startPlayback = async attempt => {
    await enqueue(async () => {
      if (!isCurrent(attempt)) return
      onBeforePlay(attempt.track)
      if (!isCurrent(attempt)) return
      await post('play', { deviceId: device.id(), spotifyUri: attempt.uri })
      if (session === attempt) attempt.commandAccepted = true
    })
    if (!isCurrent(attempt)) return { started: false, cancelled: true }
    ticker = setInterval(() => {
      refresh(attempt)
    }, playbackPollMs)
    startTimer = setTimeout(() => {
      if (session === attempt && !attempt.started)
        failSession(
          failure(
            'playback_timeout',
            'Spotify не начал воспроизведение. Нажмите Play ещё раз.',
          ),
        )
    }, playbackStartTimeoutMs)
    await refresh(attempt)
    return {
      started: attempt.started,
      waiting: session === attempt && !attempt.started,
    }
  }

  const pause = async () => {
    assertAlive()
    const active = session
    if (!active?.started) return onStop()
    active.userPaused = true
    await pauseLocal(device.current(), generation)
    await refresh(active)
  }

  const resume = async () => {
    assertAlive()
    const active = session
    const localPlayer = device.current()
    if (!active?.started || !localPlayer) return
    const activation = localPlayer.activateElement()
    await activation
    if (!ownsDevice(active, localPlayer)) return
    const current = await localPlayer.getCurrentState()
    if (!ownsDevice(active, localPlayer)) return
    if (!current) {
      finish('device_lost')
      return
    }
    if (!current.paused) return
    active.userPaused = false
    await localPlayer.resume()
    await refresh(active)
  }

  const seek = async seconds => {
    assertAlive()
    if (!Number.isFinite(seconds))
      throw failure('invalid_seek', 'Некорректная позиция воспроизведения.')
    const active = session
    const localPlayer = device.current()
    if (!active?.started || !localPlayer) return
    try {
      const local = await localPlayer.getCurrentState()
      if (!ownsDevice(active, localPlayer)) return
      if (!local) {
        finish('device_lost')
        return
      }
      active.seekingUntil = Date.now() + seekGraceMs
      await localPlayer.seek(
        Math.round(clamp(seconds, state().duration || Infinity) * 1000),
      )
      await refresh(active)
    } catch (error) {
      if (active === session) failSession(error)
      throw error
    }
  }

  const setVolume = async value => {
    assertAlive()
    if (!Number.isFinite(value))
      throw failure('invalid_volume', 'Некорректная громкость.')
    const next = clamp(value)
    const localPlayer = device.current()
    const active = session
    const expectedGeneration = generation
    if (localPlayer)
      await localPlayer.setVolume(next).catch(error => {
        if (active === session)
          reportPlaybackError(error, localPlayer, expectedGeneration)
        throw error
      })
    if (
      !isDisposed() &&
      device.current() === localPlayer &&
      session === active &&
      generation === expectedGeneration
    )
      emit({ volume: next })
  }

  const begin = (track, uri) => {
    clearPlaybackTimers()
    const attempt = {
      uri,
      track: { ...track, spotifyUri: uri },
      started: false,
      commandAccepted: false,
      generation: ++generation,
    }
    session = attempt
    emit({
      track: attempt.track,
      elapsed: 0,
      duration: track.duration || 0,
      waiting: true,
      paused: true,
    })
    return attempt
  }

  const dispose = () => {
    generation += 1
    session = null
    clearPlaybackTimers()
  }

  const deviceLost = () => {
    if (session?.started) finish('device_lost')
    else if (session)
      failSession(
        failure('device_lost', 'Устройство Spotify отключилось.'),
        false,
      )
  }

  return {
    begin,
    finish,
    refresh,
    pauseLocal,
    pause,
    resume,
    seek,
    setVolume,
    dispose,
    deviceLost,
    start: startPlayback,
    current: isCurrent,
    fail: failSession,
    reportError: reportPlaybackError,
    nextGeneration: () => generation + 1,
  }
}
