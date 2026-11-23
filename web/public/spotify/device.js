// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import { deviceTimeoutMs, sdkErrorEvents } from './constants/client.js'
import { failure } from './errors.js'

export function createSpotifyDevice({
  account,
  loadSdk,
  name,
  volume,
  assertAlive,
  isDisposed,
  onDevice,
  onChange,
  onLost,
  onFailure,
  report,
}) {
  let player = null
  let playerListeners = []
  let connection = null
  let rejectConnection = null
  let deviceId = null

  const emit = patch => {
    deviceId = patch.deviceId
    onDevice(deviceId)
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
    if (player && deviceId) return { deviceId: deviceId }
    if (connection) return connection
    const epoch = account.epoch()
    const task = (async () => {
      const status = account.current() || (await account.status())
      if (!status?.configured)
        throw failure('not_configured', 'Spotify пока не настроен на сервере.')
      if (!status.connected)
        throw failure('login_required', 'Сначала подключите аккаунт Spotify.')
      const SDK = await loadSdk()
      if (isDisposed() || epoch !== account.epoch())
        throw failure('cancelled', 'Подключение Spotify отменено.')
      if (player) detachPlayer()
      const localPlayer = new SDK.Player({
        name,
        volume: volume(),
        enableMediaSession: false,
        getOAuthToken: callback => {
          const tokenEpoch = account.epoch()
          account
            .tokenForSdk()
            .then(value => {
              if (
                !isDisposed() &&
                tokenEpoch === account.epoch() &&
                localPlayer === player
              )
                callback(value)
            })
            .catch(error => {
              if (localPlayer !== player || tokenEpoch !== account.epoch())
                return
              rejectConnection?.(error)
              onFailure(error, false)
            })
        },
      })
      player = localPlayer
      const listen = (event, callback) => {
        const guarded = payload => {
          if (!isDisposed() && player === localPlayer) callback(payload)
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
          deviceTimeoutMs,
        )
        rejectConnection = error => {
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
          onLost()
        })
        listen('player_state_changed', () => {
          onChange()
        })
        listen('autoplay_failed', () =>
          onFailure(
            failure(
              'gesture_required',
              'Браузер остановил автозапуск Spotify. Нажмите Play ещё раз.',
            ),
          ),
        )
        for (const event of sdkErrorEvents) {
          listen(event, ({ message }) => {
            if (event === 'authentication_error') {
              account.invalidateToken()
            }
            const error = failure(
              event,
              message || 'Не удалось запустить Spotify.',
            )
            rejectConnection?.(error)
            onFailure(error)
            if (event === 'authentication_error') detachPlayer()
          })
        }
        Promise.resolve(localPlayer.connect())
          .then(connected => {
            if (!connected)
              rejectConnection?.(
                failure(
                  'connect_failed',
                  'Не удалось подключить браузер к Spotify.',
                ),
              )
          })
          .catch(error => rejectConnection?.(error))
      })
    })()
    connection = task
    try {
      return await task
    } catch (error) {
      if (epoch === account.epoch() && !isDisposed()) {
        detachPlayer()
        report(error)
      }
      throw error
    } finally {
      if (connection === task) connection = null
    }
  }

  return {
    connect,
    detach: detachPlayer,
    reject: error => rejectConnection?.(error),
    current: () => player,
    id: () => deviceId,
  }
}
