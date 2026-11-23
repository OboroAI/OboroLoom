import { LASTFM_ENDPOINT } from '../constants/providers.mjs'
import { boundedLimit, interleave, ranked, stableId } from './candidates.mjs'
import { isMusicBrainzId } from './listenbrainz/recordings.mjs'
import { apiUrl, createTransport, publicLink } from './transport.mjs'

function normalize(row, source, position) {
  const artist = row?.artist?.name || row?.artist
  const title = row?.name
  if (typeof artist !== 'string' || !title) return
  const recordingMbid = isMusicBrainzId(row.mbid) ? row.mbid : undefined
  const url = publicLink(row.url, ['www.last.fm', 'last.fm'])
  return ranked(
    {
      id: recordingMbid
        ? `lastfm:${recordingMbid}`
        : stableId('lastfm', artist, title),
      artist,
      title,
      recordingMbid,
      attribution: 'Last.fm',
      url,
      sourceUrl: url,
      provider: 'lastfm',
    },
    source,
    position,
  )
}

export function createLastFm(config = {}, options) {
  const api = createTransport('Last.fm', options)
  async function call(method, params, signal) {
    if (!config.enabled || !config.apiKey)
      throw new Error('Last.fm requires an enabled API key')
    const response = await api.json(
      apiUrl(LASTFM_ENDPOINT, '', {
        ...params,
        method,
        api_key: config.apiKey,
        format: 'json',
      }),
      { signal },
    )
    if (method === 'track.getSimilar' && response.error === 6) return {}
    if (response.error)
      throw new Error(`Last.fm API error ${Number(response.error)}`)
    return response
  }

  async function artistInfo(artist, signal, limit = 6) {
    const [similar, top] = await Promise.all([
      call('artist.getSimilar', { artist, limit }, signal),
      call('artist.getTopTracks', { artist, limit }, signal),
    ])
    return {
      similarArtists: (similar.similarartists?.artist ?? []).map(row => ({
        name: row.name,
        url: publicLink(row.url, ['www.last.fm', 'last.fm']),
        provider: 'lastfm',
      })),
      topTracks: (top.toptracks?.track ?? [])
        .map((row, i) => normalize(row, 'lastfm-top', i))
        .filter(Boolean),
    }
  }

  return {
    check: async signal => {
      await call('artist.getInfo', { artist: 'Björk' }, signal)
      return 'Last.fm connected'
    },
    artistInfo,
    async search({ seed, limit, signal }) {
      if (!seed?.artist) return { tracks: [], warnings: [] }
      const wanted = boundedLimit(limit)
      const exact = await call(
        'track.getSimilar',
        {
          artist: seed.artist,
          track: seed.title,
          limit: wanted,
          autocorrect: 0,
        },
        signal,
      )
      const records = (exact.similartracks?.track ?? [])
        .map((row, i) => normalize(row, 'lastfm-track', i))
        .filter(Boolean)
      if (records.length) return { tracks: records, warnings: [] }

      const similar = await call(
        'artist.getSimilar',
        { artist: seed.artist, limit: 4 },
        signal,
      )
      const artists = (similar.similarartists?.artist ?? []).slice(0, 4)
      const groups = await Promise.allSettled(
        artists.map(async artist => {
          const data = await call(
            'artist.getTopTracks',
            {
              artist: artist.name,
              limit: Math.ceil(wanted / artists.length) + 1,
            },
            signal,
          )
          return (data.toptracks?.track ?? [])
            .map((row, i) => normalize(row, `lastfm-artist:${artist.name}`, i))
            .filter(Boolean)
        }),
      )
      signal?.throwIfAborted()
      return {
        tracks: interleave(
          groups
            .filter(item => item.status === 'fulfilled')
            .map(item => item.value),
        ).slice(0, wanted),
        warnings: groups
          .filter(item => item.status === 'rejected')
          .map(item => item.reason.message),
      }
    },
  }
}
