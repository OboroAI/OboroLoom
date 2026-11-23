// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import { tokenRefreshMarginMs } from './constants/client.js'
import { failure } from './errors.js'

export function createSpotifyAccount({ request, assertAlive, isDisposed }) {
  let auth = null
  let token = null
  let tokenTask = null
  let lifecycle = 0

  const post = (path, body) =>
    request(`/spotify/${path}`, {
      method: 'POST',
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  const tokenForSdk = async () => {
    assertAlive()
    if (token && token.expiresAt > Date.now() + tokenRefreshMarginMs)
      return token.value
    if (tokenTask) return tokenTask
    const epoch = lifecycle
    const task = post('token').then(result => {
      if (epoch !== lifecycle || isDisposed())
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
    if (epoch === lifecycle && !isDisposed()) auth = result
    return result
  }

  function reset(reconnect = false) {
    lifecycle += 1
    token = null
    tokenTask = null
    auth = reconnect
      ? { ...auth, configured: auth?.configured ?? true, connected: false }
      : null
  }

  return {
    post,
    status,
    tokenForSdk,
    reset,
    current: () => auth,
    epoch: () => lifecycle,
    invalidateToken: () => {
      token = null
      auth = null
    },
  }
}
