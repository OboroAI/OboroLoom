import { DEEZER_ENDPOINT } from '../constants/providers.mjs'
import { RECORDING_DURATION_TOLERANCE_SECONDS } from '../constants/recording-identity.mjs'
import { normalizedName } from '../text.mjs'
import { boundedLimit, interleave, ranked } from './candidates.mjs'
import { discoveryGenreTerms } from './genres.mjs'
import { apiUrl, createTransport, publicLink } from './transport.mjs'

const safeTerm = value =>
  String(value ?? '')
    .replace(/["\\]/g, ' ')
    .slice(0, 200)
const trackId = value => /^\d+$/.test(String(value ?? ''))

function normalize(row, source, index) {
  if (!trackId(row.id) || !row.artist?.name || !row.title) return
  const url = `https://www.deezer.com/track/${row.id}`
  return ranked(
    {
      id: `deezer:${row.id}`,
      deezerId: String(row.id),
      title: row.title,
      artist: row.artist.name,
      album: row.album?.title,
      duration: Number(row.duration) || undefined,
      isrc: row.isrc || undefined,
      url,
      sourceUrl: url,
      provider: 'deezer',
      attribution: 'Deezer',
      coverUrl: publicLink(row.album?.cover_medium, [
        'cdn-images.dzcdn.net',
        'e-cdns-images.dzcdn.net',
        'api.deezer.com',
      ]),
    },
    source,
    index,
  )
}

export function createDeezer(config = {}, options) {
  const api = createTransport('Deezer', options)
  async function get(path, params, signal) {
    if (!config.enabled) throw new Error('Deezer is disabled')
    const value = await api.json(apiUrl(DEEZER_ENDPOINT, path, params), {
      signal,
    })
    if (value.error)
      throw new Error(`Deezer API error ${Number(value.error.code)}`)
    return value
  }

  async function similar(seed, limit, signal) {
    const q = `artist:"${safeTerm(seed.artist)}" track:"${safeTerm(seed.title)}"`
    const matches =
      (await get('search/track', { q, limit: 12 }, signal)).data ?? []
    const exact = matches.filter(
      row =>
        normalizedName(row.title) === normalizedName(seed.title) &&
        normalizedName(row.artist?.name) === normalizedName(seed.artist) &&
        (!seed.duration ||
          Math.abs(row.duration - seed.duration) <=
            RECORDING_DURATION_TOLERANCE_SECONDS),
    )
    const ids = [...new Set(exact.map(row => row.artist.id).filter(trackId))]
    if (ids.length !== 1) return []
    const artists =
      (await get(`artist/${ids[0]}/related`, { limit: 3 }, signal)).data ?? []
    const groups = await Promise.all(
      artists
        .filter(row => trackId(row.id))
        .slice(0, 3)
        .map(
          async row =>
            (
              await get(
                `artist/${row.id}/top`,
                { limit: Math.ceil(limit / 3) + 1 },
                signal,
              )
            ).data ?? [],
        ),
    )
    return interleave(groups)
      .map((row, i) => normalize(row, 'deezer-related', i))
      .filter(Boolean)
  }

  async function playlist(genre, limit, signal) {
    const search = await get('search/playlist', { q: genre, limit: 1 }, signal)
    const id = search.data?.[0]?.id
    if (!trackId(id)) return []
    const response = await get(`playlist/${id}/tracks`, { limit }, signal)
    return (response.data ?? [])
      .map((row, i) => normalize(row, `deezer-playlist:${genre}`, i))
      .filter(Boolean)
  }

  return {
    check: async signal => {
      await get('genre', {}, signal)
      return 'Deezer metadata connected'
    },
    async search({ seed, query, explicitGenre, profile, limit, signal }) {
      const max = boundedLimit(limit)
      const requests = []
      if (seed?.title && seed.artist) requests.push(similar(seed, max, signal))
      const genre = explicitGenre || discoveryGenreTerms(profile, query)[0]
      if (genre) requests.push(playlist(genre, max, signal))
      const results = await Promise.allSettled(requests)
      signal?.throwIfAborted()
      return {
        tracks: interleave(
          results.filter(r => r.status === 'fulfilled').map(r => r.value),
        ).slice(0, max),
        warnings: results
          .filter(r => r.status === 'rejected')
          .map(r => r.reason.message),
      }
    },
  }
}
