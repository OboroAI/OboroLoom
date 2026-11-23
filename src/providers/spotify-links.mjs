import { SPOTIFY_SEARCH, SPOTIFY_TOKEN } from '../constants/providers.mjs'
import { RECORDING_DURATION_TOLERANCE_SECONDS } from '../constants/recording-identity.mjs'
import { normalizedName } from '../text.mjs'
import { isrcOf } from './musicbrainz.mjs'
import { apiUrl, createTransport } from './transport.mjs'

function exactMatch(row, track, code) {
  if (!row || normalizedName(row.name) !== normalizedName(track.title))
    return false
  if (
    !row.artists?.some(
      artist => normalizedName(artist.name) === normalizedName(track.artist),
    )
  )
    return false
  if (
    track.duration &&
    (!Number.isFinite(row.duration_ms) ||
      Math.abs(row.duration_ms / 1000 - track.duration) >
        RECORDING_DURATION_TOLERANCE_SECONDS)
  )
    return false
  const rowCode = isrcOf({ isrc: row.external_ids?.isrc })
  return !code || !rowCode || code === rowCode
}

export function createSpotifyLinks(config = {}, options) {
  const api = createTransport('Spotify', options)
  let access
  let expires = 0
  async function token(signal) {
    if (
      !config.enabled ||
      !config.clientId ||
      !config.clientSecret ||
      !/^[A-Z]{2}$/.test(config.market || '')
    ) {
      throw new Error(
        'Spotify catalog requires clientId, clientSecret and a two-letter uppercase market',
      )
    }
    if (access && expires > Date.now()) return access
    const data = await api.json(SPOTIFY_TOKEN, {
      method: 'POST',
      signal,
      body: new URLSearchParams({ grant_type: 'client_credentials' }),
      headers: {
        Authorization:
          'Basic ' +
          Buffer.from(`${config.clientId}:${config.clientSecret}`).toString(
            'base64',
          ),
      },
    })
    if (!data.access_token || !Number.isFinite(data.expires_in))
      throw new Error('Spotify token unavailable')
    access = data.access_token
    expires = Date.now() + (data.expires_in - 60) * 1000
    return access
  }

  return {
    check: async signal => {
      access = undefined
      const auth = await token(signal)
      const url = apiUrl(SPOTIFY_SEARCH, '', {
        q: 'ambient',
        type: 'track',
        market: config.market,
        limit: 1,
      })
      const data = await api.json(url, {
        signal,
        headers: { Authorization: `Bearer ${auth}` },
      })
      if (!Array.isArray(data.tracks?.items))
        throw new Error('Spotify search response is invalid')

      return 'Spotify catalog connected'
    },
    async link(track, signal) {
      const auth = await token(signal)
      const code = isrcOf(track)
      const escape = value =>
        String(value || '')
          .replace(/["\\]/g, ' ')
          .slice(0, 200)
      const queries = [
        code && `isrc:${code}`,
        `track:"${escape(track.title)}" artist:"${escape(track.artist)}"`,
      ].filter(Boolean)
      for (const q of queries) {
        const url = apiUrl(SPOTIFY_SEARCH, '', {
          q,
          type: 'track',
          market: config.market,
          limit: 5,
        })
        const data = await api.json(url, {
          signal,
          headers: { Authorization: `Bearer ${auth}` },
        })
        const matches = (data.tracks?.items ?? []).filter(row =>
          exactMatch(row, track, code),
        )
        const match =
          matches.find(
            row => code && isrcOf({ isrc: row.external_ids?.isrc }) === code,
          ) ?? (matches.length === 1 ? matches[0] : undefined)
        if (/^[A-Za-z0-9]{22}$/.test(match?.id ?? ''))
          return `https://open.spotify.com/track/${match.id}`
      }
    },
  }
}
