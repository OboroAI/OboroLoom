// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import { clamp, failure, reconnectErrors } from './constants/client.js'
import { loadSpotifySdk, spotifyTrackUri } from './sdk.js'
import { createSpotifyLogin } from './login.js'
import { playbackObservation } from './observation.js'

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
  name = 'Oboro Music',
  volume = 1,
  windowObject = window,
  documentObject = document,
  loadSdk = () => loadSpotifySdk(windowObject, documentObject),
} = {}) {
  if (typeof request !== 'function') throw new TypeError('request is required')
  let disposed = false
  let auth = null
  let player = null
  let playerListeners = []
  let connection = null
  let rejectConnection = null
  let token = null
  let tokenTask = null
  let lifecycle = 0
  let generation = 0
  let observation = 0
  let session = null
  let ticker = null
  let startTimer = null
  let commands = Promise.resolve()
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
  const post = (path, body) =>
    request(`/spotify/${path}`, {
      method: 'POST',
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  const assertAlive = () => {
    if (disposed) throw failure('disposed', 'Плеер Spotify закрыт.')
  }
  const emit = (patch) => {
    state = { ...state, ...patch }
    if (!disposed) onState({ ...state })
  }
  const report = (error) => {
    const value = error instanceof Error ? error : new Error(String(error))
    if (!disposed && !reported.has(value)) {
      reported.add(value)
      const code = value.code || value.message
      if (reconnectErrors.has(code)) {
        value.code = code
        lifecycle += 1
        token = null
        tokenTask = null
        auth = {
          ...auth,
          configured: auth?.configured ?? true,
          connected: false,
        }
        rejectConnection?.(value)
        detachPlayer()
      }
      onError(value)
    }
    return value
  }
  const reportPlaybackError = (error, expectedPlayer, expectedGeneration) => {
    if (
      !disposed &&
      player === expectedPlayer &&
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
  const finish = (reason) => {
    const previous = session
    session = null
    generation += 1
    const finishedGeneration = generation
    observation += 1
    clearPlaybackTimers()
    emit({ paused: true, waiting: false })
    if (previous?.started && !disposed) onEnd({ reason, track: previous.track })
    return finishedGeneration
  }
  const enqueue = (action) => {
    commands = commands.catch(() => {}).then(action)
    return commands
  }
  const pauseLocal = (
    expectedPlayer = player,
    expectedGeneration = generation,
  ) =>
    enqueue(async () => {
      if (
        !expectedPlayer ||
        expectedPlayer !== player ||
        expectedGeneration !== generation
      )
        return
      // Null means the account is playing elsewhere. Never issue a remote pause.
      const local = await expectedPlayer.getCurrentState()
      if (
        local &&
        expectedPlayer === player &&
        expectedGeneration === generation
      )
        await expectedPlayer.pause()
    })
  const failSession = (error, shouldPause = true) => {
    const localPlayer = player
    const finishedGeneration = finish('error')
    report(error)
    if (shouldPause)
      pauseLocal(localPlayer, finishedGeneration).catch((error) =>
        reportPlaybackError(error, localPlayer, finishedGeneration),
      )
  }
  const tokenForSdk = async () => {
    assertAlive()
    if (token && token.expiresAt > Date.now() + 60000) return token.value
    if (tokenTask) return tokenTask
    const epoch = lifecycle
    const task = post('token').then((result) => {
      if (epoch !== lifecycle || disposed)
        throw failure('cancelled', 'Подключение Spotify отменено.')
      if (
        !result?.accessToken ||
        !Number.isFinite(result.expiresIn) ||
        result.expiresIn <= 0
      )
        throw failure('invalid_token', 'Spotify не выдал действующий токен.')
      token = {
        value: result.accessToken,
        expiresAt: Date.now() + result.expiresIn * 1000,
      }
      return token.value
    })
    tokenTask = task
    try {
      return await task
    } finally {
      if (tokenTask === task) tokenTask = null
    }
  }
  const status = async () => {
    assertAlive()
    const epoch = lifecycle
    const result = await request('/spotify/status')
    if (epoch === lifecycle && !disposed) auth = result
    return result
  }
  const isCurrent = attempt => !disposed && attempt === session
  const ownsDevice = (attempt, device) => isCurrent(attempt) && device === player
  const applyObservation = (active, device, update) => {
    if (update.action === 'device_lost') return finish('device_lost')
    if (update.action === 'end_and_pause') {
      const finished = finish('end')
      pauseLocal(device, finished).catch(error => reportPlaybackError(error, device, finished))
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
    const localPlayer = player
    if (!expectedSession || !isCurrent(expectedSession) || !localPlayer) return
    const ticket = ++observation
    try {
      // Read current local state instead of trusting a delayed event payload.
      const current = await localPlayer.getCurrentState()
      if (ticket !== observation || !ownsDevice(expectedSession, localPlayer)) return
      applyObservation(expectedSession, localPlayer, playbackObservation(expectedSession, current))
    } catch (error) {
      if (isCurrent(expectedSession)) failSession(error, false)
    }
  }
  const detachPlayer = () => {
    const old = player
    player = null
    playerListeners.forEach(([event, listener]) =>
      old?.removeListener(event, listener),
    )
    playerListeners = []
    old?.disconnect()
    connection = null
    rejectConnection = null
    emit({ deviceId: null })
  }
  const connect = async () => {
    assertAlive()
    if (player && state.deviceId) return { deviceId: state.deviceId }
    if (connection) return connection
    const epoch = lifecycle
    const task = (async () => {
      const account = auth || (await status())
      if (!account?.configured)
        throw failure('not_configured', 'Spotify пока не настроен на сервере.')
      if (!account.connected)
        throw failure('login_required', 'Сначала подключите аккаунт Spotify.')
      const SDK = await loadSdk()
      if (disposed || epoch !== lifecycle)
        throw failure('cancelled', 'Подключение Spotify отменено.')
      if (player) detachPlayer()
      const localPlayer = new SDK.Player({
        name,
        volume: state.volume,
        enableMediaSession: false,
        getOAuthToken: (callback) => {
          const tokenEpoch = lifecycle
          tokenForSdk()
            .then((value) => {
              if (
                !disposed &&
                tokenEpoch === lifecycle &&
                localPlayer === player
              )
                callback(value)
            })
            .catch((error) => {
              if (localPlayer !== player || tokenEpoch !== lifecycle) return
              rejectConnection?.(error)
              failSession(error, false)
            })
        },
      })
      player = localPlayer
      const listen = (event, callback) => {
        const guarded = (payload) => {
          if (!disposed && player === localPlayer) callback(payload)
        }
        playerListeners.push([event, guarded])
        localPlayer.addListener(event, guarded)
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(
          () =>
            reject(
              failure(
                'device_timeout',
                'Spotify не подключил браузер. Повторите попытку.',
              ),
            ),
          30000,
        )
        rejectConnection = (error) => {
          clearTimeout(timer)
          reject(error)
        }
        listen('ready', ({ device_id: deviceId }) => {
          clearTimeout(timer)
          rejectConnection = null
          emit({ deviceId })
          resolve({ deviceId })
        })
        listen('not_ready', () => {
          rejectConnection?.(
            failure('device_lost', 'Устройство Spotify отключилось.'),
          )
          emit({ deviceId: null })
          if (session?.started) finish('device_lost')
          else if (session)
            failSession(
              failure('device_lost', 'Устройство Spotify отключилось.'),
              false,
            )
        })
        listen('player_state_changed', () => {
          refresh()
        })
        listen('autoplay_failed', () =>
          failSession(
            failure(
              'gesture_required',
              'Браузер остановил автозапуск Spotify. Нажмите Play ещё раз.',
            ),
          ),
        )
        for (const event of [
          'initialization_error',
          'authentication_error',
          'account_error',
          'playback_error',
        ]) {
          listen(event, ({ message }) => {
            if (event === 'authentication_error') {
              token = null
              auth = null
            }
            const error = failure(
              event,
              message || 'Не удалось запустить Spotify.',
            )
            rejectConnection?.(error)
            failSession(error)
            if (event === 'authentication_error') detachPlayer()
          })
        }
        Promise.resolve(localPlayer.connect())
          .then((connected) => {
            if (!connected)
              rejectConnection?.(
                failure(
                  'connect_failed',
                  'Не удалось подключить браузер к Spotify.',
                ),
              )
          })
          .catch((error) => rejectConnection?.(error))
      })
    })()
    connection = task
    try {
      return await task
    } catch (error) {
      if (epoch === lifecycle && !disposed) {
        detachPlayer()
        report(error)
      }
      throw error
    } finally {
      if (connection === task) connection = null
    }
  }
  const authorization = createSpotifyLogin({ windowObject, post, status, connect, report, assertAlive })
  const { openPopup, closePopup, loginWithPopup, login } = authorization
  const authorizePlayback = async (account, popup, generation) => {
    if (!account.configured)
      throw failure('not_configured', 'Spotify пока не настроен на сервере.')
    if (account.connected) return closePopup(popup, generation)
    await (authorization.pending() || loginWithPopup(popup))
  }
  const startPlayback = async attempt => {
    await enqueue(async () => {
      if (!isCurrent(attempt)) return
      onBeforePlay(attempt.track)
      if (!isCurrent(attempt)) return
      await post('play', { deviceId: state.deviceId, spotifyUri: attempt.uri })
      if (session === attempt) attempt.commandAccepted = true
    })
    if (!isCurrent(attempt))
      return { started: false, cancelled: true }
    ticker = setInterval(() => {
      refresh(attempt)
    }, 1000)
    startTimer = setTimeout(() => {
      if (session === attempt && !attempt.started)
        failSession(
          failure(
            'playback_timeout',
            'Spotify не начал воспроизведение. Нажмите Play ещё раз.',
          ),
        )
    }, 20000)
    await refresh(attempt)
    return { started: attempt.started, waiting: session === attempt && !attempt.started }
  }
  const play = (track) => {
    let uri,
      popup,
      activated = false
    try {
      assertAlive()
      uri = spotifyTrackUri(track)
      if (player && state.deviceId) {
        // Must remain in the click's synchronous call stack, before any await.
        const activation = player.activateElement()
        Promise.resolve(activation).catch(() => {})
        activated = true
      } else if (!auth?.connected && !authorization.pending())
        popup = openPopup(generation + 1)
    } catch (error) {
      return Promise.reject(report(error))
    }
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
    return (async () => {
      const account = auth || (await status())
      if (!isCurrent(attempt)) {
        closePopup(popup, attempt.generation)
        return { started: false, cancelled: true }
      }
      await authorizePlayback(account, popup, attempt.generation)
      popup = null
      await connect()
      if (!isCurrent(attempt))
        return { started: false, cancelled: true }
      if (!activated) {
        finish('prepared')
        return { started: false, requiresGesture: true, reason: 'device_ready' }
      }
      return startPlayback(attempt)
    })().catch((error) => {
      closePopup(popup, attempt.generation)
      if (session === attempt) failSession(error)
      throw error
    })
  }
  const stop = async () => {
    assertAlive()
    const localPlayer = player
    const finishedGeneration = finish('stop')
    authorization.cancel()
    await pauseLocal(localPlayer, finishedGeneration).catch((error) => {
      throw reportPlaybackError(error, localPlayer, finishedGeneration)
    })
  }
  const pause = async () => {
    assertAlive()
    const active = session
    if (!active?.started) return stop()
    active.userPaused = true
    await pauseLocal(player, generation)
    await refresh(active)
  }
  const resume = async () => {
    assertAlive()
    const active = session
    const localPlayer = player
    if (!active?.started || !localPlayer) return
    const activation = localPlayer.activateElement()
    await activation
    if (!ownsDevice(active, localPlayer)) return
    const current = await localPlayer.getCurrentState()
    if (!ownsDevice(active, localPlayer)) return
    if (!current) { finish('device_lost'); return }
    if (!current.paused) return
    active.userPaused = false
    await localPlayer.resume()
    await refresh(active)
  }
  const seek = async (seconds) => {
    assertAlive()
    if (!Number.isFinite(seconds))
      throw failure('invalid_seek', 'Некорректная позиция воспроизведения.')
    const active = session
    const localPlayer = player
    if (!active?.started || !localPlayer) return
    try {
      const local = await localPlayer.getCurrentState()
      if (!ownsDevice(active, localPlayer)) return
      if (!local) {
        finish('device_lost')
        return
      }
      active.seekingUntil = Date.now() + 3000
      await localPlayer.seek(
        Math.round(clamp(seconds, state.duration || Infinity) * 1000),
      )
      await refresh(active)
    } catch (error) {
      if (active === session) failSession(error)
      throw error
    }
  }
  const setVolume = async (value) => {
    assertAlive()
    if (!Number.isFinite(value))
      throw failure('invalid_volume', 'Некорректная громкость.')
    const next = clamp(value)
    const localPlayer = player
    const active = session
    const expectedGeneration = generation
    if (localPlayer)
      await localPlayer.setVolume(next).catch((error) => {
        if (active === session)
          reportPlaybackError(error, localPlayer, expectedGeneration)
        throw error
      })
    if (
      !disposed &&
      player === localPlayer &&
      session === active &&
      generation === expectedGeneration
    )
      emit({ volume: next })
  }
  const disconnect = async () => {
    assertAlive()
    finish('disconnect')
    lifecycle += 1
    authorization.cancel()
    token = null
    tokenTask = null
    auth = null
    rejectConnection?.(failure('cancelled', 'Подключение Spotify отменено.'))
    await pauseLocal().catch(report)
    detachPlayer()
    return request('/spotify/disconnect', { method: 'DELETE' }).catch(
      (error) => {
        throw report(error)
      },
    )
  }
  const dispose = () => {
    if (disposed) return
    disposed = true
    lifecycle += 1
    generation += 1
    session = null
    clearPlaybackTimers()
    authorization.cancel()
    token = null
    tokenTask = null
    rejectConnection?.(failure('disposed', 'Плеер Spotify закрыт.'))
    detachPlayer()
  }
  return {
    status,
    login,
    connect,
    play,
    pause, resume, stop,
    seek,
    setVolume,
    disconnect,
    dispose,
    getState: () => ({ ...state }),
  }
}
