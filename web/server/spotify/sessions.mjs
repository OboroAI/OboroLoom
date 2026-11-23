// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import { openCredentials } from './credentials.mjs'
import { fail, secretString } from './protocol.mjs'
import { SPOTIFY_LIMITS } from '../../constants/spotify.mjs'

export function createSpotifySessions({
  cacheDir,
  clientSecret,
  clientId,
  exchange,
  now,
}) {
  const access = new Map()
  const locks = new Map()

  async function locked(key, action) {
    const previous = locks.get(key) || Promise.resolve()
    const pending = previous.catch(() => {}).then(action)
    locks.set(key, pending)
    try {
      return await pending
    } finally {
      if (locks.get(key) === pending) locks.delete(key)
    }
  }

  const {
    read,
    write,
    remove: erase,
  } = openCredentials(cacheDir, clientSecret, clientId)
  async function remove(key) {
    await erase(key)
    access.delete(key)
  }

  function remember(key, result) {
    if (!access.has(key) && access.size >= SPOTIFY_LIMITS.accessTokens)
      access.delete(access.keys().next().value)
    const token = {
      accessToken: result.access_token,
      expiresAt: now() + result.expires_in * 1000,
    }
    access.set(key, token)
    return token
  }

  async function token(key, force = false) {
    const current = access.get(key)
    if (
      !force &&
      current &&
      current.expiresAt > now() + SPOTIFY_LIMITS.refreshMarginMs
    )
      return current
    const record = await read(key)
    if (!record) throw fail(401, 'spotify_not_connected')
    let result
    try {
      result = await exchange({
        grant_type: 'refresh_token',
        refresh_token: record.refreshToken,
      })
    } catch (error) {
      if (
        ['spotify_reconnect_required', 'spotify_missing_scopes'].includes(
          error.reason,
        )
      )
        await remove(key)
      throw error
    }
    if (result.refresh_token !== undefined) {
      if (!secretString(result.refresh_token))
        throw fail(502, 'spotify_invalid_response')
      await write(key, { ...record, refreshToken: result.refresh_token })
    }
    return remember(key, result)
  }

  return {
    locked,
    read,
    remove,
    token,
    expiresAt: key => access.get(key)?.expiresAt,
    prune() {
      for (const [id, value] of access) {
        if (value.expiresAt <= now()) access.delete(id)
      }
    },
    async saveGrant(key, result) {
      await write(key, {
        refreshToken: result.refresh_token,
        connectedAt: now(),
      })
      remember(key, result)
    },
  }
}
