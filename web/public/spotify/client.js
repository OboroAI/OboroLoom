// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import { reconnectErrors } from './constants/client.js'
import { clamp, failure } from './errors.js'
import { createSpotifyAccount } from './account.js'
import { createSpotifyDevice } from './device.js'
import { loadSpotifySdk, spotifyTrackUri } from './sdk.js'
import { createSpotifyLogin } from './login.js'
import { createSpotifyPlayback } from './playback.js'

export { loadSpotifySdk, spotifyTrackUri }
/**
 * request is discoveryRequest(path, fetchOptions). Access tokens live in memory.
 * Call play/login directly from a click: popup and activateElement happen before
 * the first await. A newly prepared device returns requiresGesture for another
 * Play click. onEnd fires once, only for a session that actually started.
 */
export function createSpotifyClient({
  request,
  onState = () => {},
  onEnd = () => {},
  onError = () => {},
  onBeforePlay = () => {},
  name = 'Oboro Loom',
  volume = 1,
  windowObject = window,
  documentObject = document,
  loadSdk = () => loadSpotifySdk(windowObject, documentObject),
} = {}) {
  if (typeof request !== 'function') throw new TypeError('request is required')
  let disposed = false
  const reported = new WeakSet()
  let state = {
    track: null,
    paused: true,
    elapsed: 0,
    duration: 0,
    waiting: false,
    volume: Number.isFinite(volume) ? clamp(volume) : 1,
    deviceId: null,
  }

  const assertAlive = () => {
    if (disposed) throw failure('disposed', 'Плеер Spotify закрыт.')
  }

  const emit = patch => {
    state = { ...state, ...patch }
    if (!disposed) onState({ ...state })
  }

  const report = error => {
    const value = error instanceof Error ? error : new Error(String(error))
    if (!disposed && !reported.has(value)) {
      reported.add(value)
      const code = value.code || value.message
      if (reconnectErrors.has(code)) {
        value.code = code
        account.reset(true)
        device.reject(value)
        device.detach()
      }
      onError(value)
    }
    return value
  }

  const account = createSpotifyAccount({
    request,
    assertAlive,
    isDisposed: () => disposed,
  })

  const { post, status } = account
  const device = createSpotifyDevice({
    account,
    loadSdk,
    name,
    volume: () => state.volume,
    assertAlive,
    isDisposed: () => disposed,
    onDevice: deviceId => emit({ deviceId }),
    onChange: () => playback.refresh(),
    onLost: () => playback.deviceLost(),
    onFailure: (error, shouldPause) => playback.fail(error, shouldPause),
    report,
  })

  const { connect } = device
  const authorization = createSpotifyLogin({
    windowObject,
    post,
    status,
    connect,
    report,
    assertAlive,
  })

  const { openPopup, closePopup, loginWithPopup, login } = authorization
  const playback = createSpotifyPlayback({
    device,
    post,
    state: () => state,
    emit,
    report,
    onBeforePlay,
    onEnd,
    isDisposed: () => disposed,
    assertAlive,
    onStop: () => stop(),
  })

  const authorizePlayback = async (account, popup, generation) => {
    if (!account.configured)
      throw failure('not_configured', 'Spotify пока не настроен на сервере.')
    if (account.connected) return closePopup(popup, generation)
    await (authorization.pending() || loginWithPopup(popup))
  }

  const play = track => {
    let uri,
      popup,
      activated = false
    try {
      assertAlive()
      uri = spotifyTrackUri(track)
      if (device.current() && state.deviceId) {
        // Must remain in the click's synchronous call stack, before any await.
        const activation = device.current().activateElement()
        Promise.resolve(activation).catch(() => {})
        activated = true
      } else if (!account.current()?.connected && !authorization.pending())
        popup = openPopup(playback.nextGeneration())
    } catch (error) {
      return Promise.reject(report(error))
    }
    const attempt = playback.begin(track, uri)
    return (async () => {
      const currentAccount = account.current() || (await status())
      if (!playback.current(attempt)) {
        closePopup(popup, attempt.generation)
        return { started: false, cancelled: true }
      }
      await authorizePlayback(currentAccount, popup, attempt.generation)
      popup = null
      await connect()
      if (!playback.current(attempt)) return { started: false, cancelled: true }
      if (!activated) {
        playback.finish('prepared')
        return { started: false, requiresGesture: true, reason: 'device_ready' }
      }
      return playback.start(attempt)
    })().catch(error => {
      closePopup(popup, attempt.generation)
      if (playback.current(attempt)) playback.fail(error)
      throw error
    })
  }

  const stop = async () => {
    assertAlive()
    const localPlayer = device.current()
    const finishedGeneration = playback.finish('stop')
    authorization.cancel()
    await playback.pauseLocal(localPlayer, finishedGeneration).catch(error => {
      throw playback.reportError(error, localPlayer, finishedGeneration)
    })
  }

  const disconnect = async () => {
    assertAlive()
    playback.finish('disconnect')
    account.reset()
    authorization.cancel()
    device.reject(failure('cancelled', 'Подключение Spotify отменено.'))
    await playback.pauseLocal().catch(report)
    device.detach()
    return request('/spotify/disconnect', { method: 'DELETE' }).catch(error => {
      throw report(error)
    })
  }

  const dispose = () => {
    if (disposed) return
    disposed = true
    account.reset()
    playback.dispose()
    authorization.cancel()
    device.reject(failure('disposed', 'Плеер Spotify закрыт.'))
    device.detach()
  }

  return {
    status,
    login,
    connect,
    play,
    pause: playback.pause,
    resume: playback.resume,
    stop,
    seek: playback.seek,
    setVolume: playback.setVolume,
    disconnect,
    dispose,
    getState: () => ({ ...state }),
  }
}
