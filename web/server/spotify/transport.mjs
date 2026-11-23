// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import { readResponseText } from '../../../src/response-body.mjs'
import { fail, secretString, SCOPES } from './protocol.mjs'

async function readPayload(response) {
  if (!response.body || response.status === 204) return {}
  try {
    const raw = await readResponseText(response.body, 65536, () =>
      Error('Oversized Spotify response'),
    )
    return raw ? JSON.parse(raw) : {}
  } catch {
    throw fail(502, 'spotify_invalid_response')
  }
}

function upstreamError(status, data) {
  if (data?.error === 'invalid_grant')
    return fail(401, 'spotify_reconnect_required')
  switch (status) {
    case 401:
      return fail(502, 'spotify_unauthorized')
    case 403:
      return fail(502, 'spotify_playback_forbidden')
    case 404:
      return fail(502, 'spotify_device_unavailable')
    case 429:
      return fail(429, 'spotify_rate_limited')
    default:
      return fail(502, 'spotify_unavailable')
  }
}

export function spotifyTransport(fetchImpl, clientId) {
  async function spotify(url, init) {
    let response
    try {
      response = await fetchImpl(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      })
    } catch {
      throw fail(502, 'spotify_unavailable')
    }
    const data = await readPayload(response)
    if (!response.ok) throw upstreamError(response.status, data)
    return data
  }

  async function exchange(params) {
    // Follow the PKCE contract: client_id + verifier, never credentials in the browser.
    const result = await spotify('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, ...params }).toString(),
    })
    if (
      !secretString(result.access_token) ||
      !Number.isFinite(result.expires_in) ||
      result.expires_in <= 0 ||
      result.expires_in > 86400 ||
      String(result.token_type).toLowerCase() !== 'bearer'
    )
      throw fail(502, 'spotify_invalid_response')
    if (
      typeof result.scope === 'string' &&
      SCOPES.split(' ').some(scope => !result.scope.split(' ').includes(scope))
    )
      throw fail(403, 'spotify_missing_scopes')
    return result
  }

  return { spotify, exchange }
}
