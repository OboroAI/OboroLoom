import { isMusicBrainzId } from './listenbrainz/recordings.mjs'
import { recordingId } from './musicbrainz.mjs'
import { publicLink } from './transport.mjs'

function musicBrainzDetails(value) {
  const artists = (value['artist-credit'] ?? [])
    .map(person => person.artist)
    .filter(row => isMusicBrainzId(row?.id))
    .map(row => ({
      id: row.id,
      name: row.name,
      url: `https://musicbrainz.org/artist/${row.id}`,
      provider: 'musicbrainz',
    }))
  const releases = (value.releases ?? [])
    .filter(row => isMusicBrainzId(row.id))
    .slice(0, 10)
    .map(row => ({
      id: row.id,
      title: row.title,
      date: row.date,
      url: `https://musicbrainz.org/release/${row.id}`,
      coverUrl: `https://coverartarchive.org/release/${row.id}/front-250`,
      provider: 'musicbrainz',
    }))
  return { artists, releases }
}

function initialLinks(track, deezerEnabled, mbid) {
  let links = (Array.isArray(track.links) ? track.links : []).filter(link =>
    publicLink(link?.url),
  )
  const sourceUrl = publicLink(track.sourceUrl || track.url)
  if (sourceUrl && !links.some(link => link.url === sourceUrl))
    links.push({
      provider: track.provider || 'source',
      url: sourceUrl,
      attribution: track.attribution,
    })
  if (deezerEnabled && /^\d+$/.test(track.deezerId ?? '')) {
    links = links.filter(link => link.provider !== 'deezer')
    links.push({
      provider: 'deezer',
      url: `https://www.deezer.com/track/${track.deezerId}`,
      widgetUrl: `https://widget.deezer.com/widget/dark/track/${track.deezerId}`,
    })
  }
  if (mbid) {
    if (
      !links.some(
        link => link.url === `https://musicbrainz.org/recording/${mbid}`,
      )
    ) {
      links.push({
        provider: 'musicbrainz',
        url: `https://musicbrainz.org/recording/${mbid}`,
      })
    }
  }

  return links
}

export function createEnrichment({
  config,
  musicbrainz,
  lastfm,
  spotify,
  deezerEnabled,
}) {
  return async function enrich(track, { signal } = {}) {
    const result = {
      links: [],
      artists: [],
      releases: [],
      topTracks: [],
      similarArtists: [],
      warnings: [],
    }
    const tasks = []
    const mbid = config.listenbrainz !== false && recordingId(track)
    result.links = initialLinks(track, deezerEnabled, mbid)
    if (mbid) {
      tasks.push(
        musicbrainz
          .lookup(
            `recording/${mbid}`,
            { inc: 'artist-credits+releases' },
            signal,
          )
          .then(value => Object.assign(result, musicBrainzDetails(value))),
      )
    }
    if (config.lastfm?.enabled && track.artist) {
      tasks.push(
        lastfm
          .artistInfo(track.artist, signal)
          .then(value => Object.assign(result, value)),
      )
    }
    if (config.spotify?.enabled)
      tasks.push(
        spotify.link(track, signal).then(url => {
          if (url) result.links.push({ provider: 'spotify', url })
        }),
      )
    for (const outcome of await Promise.allSettled(tasks)) {
      if (outcome.status === 'rejected')
        result.warnings.push(outcome.reason.message)
    }
    signal?.throwIfAborted()
    return result
  }
}
