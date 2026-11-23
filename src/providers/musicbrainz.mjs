import {
  METADATA_CACHE_BYTES,
  METADATA_CACHE_LIMIT,
  METADATA_TTL,
  MUSICBRAINZ_ORIGIN,
} from '../constants/providers.mjs'
import {
  RECORDING_DURATION_TOLERANCE_SECONDS,
  RECORDING_ISRC_PATTERN,
} from '../constants/recording-identity.mjs'
import { normalizedName } from '../text.mjs'
import { isMusicBrainzId } from './listenbrainz/recordings.mjs'
import { apiUrl, createRateGate, createTransport } from './transport.mjs'

const waitForMusicBrainz = createRateGate(1000)

export function recordingId(track) {
  return [
    track?.recordingMbid,
    track?.mbzRecordingId,
    track?.musicBrainzRecordingId,
  ]
    .find(isMusicBrainzId)
    ?.toLowerCase()
}

export function isrcOf(track) {
  return [track?.isrc, ...(track?.isrcs ?? [])]
    .map(code =>
      String(code || '')
        .toUpperCase()
        .replace(/[-\s]/g, ''),
    )
    .find(code => RECORDING_ISRC_PATTERN.test(code))
}

function quoted(value) {
  return (
    '"' +
    String(value)
      .slice(0, 300)
      .replace(/([\\"])/g, '\\$1') +
    '"'
  )
}

function matchesCredit(row, seed) {
  const credit = row['artist-credit'] ?? []
  const artist = credit
    .map(
      person =>
        (person.name || person.artist?.name || '') + (person.joinphrase || ''),
    )
    .join('')
  return !seed.artist || normalizedName(artist) === normalizedName(seed.artist)
}

function matchesRecording(seed, row) {
  if (!isMusicBrainzId(row.id) || !matchesCredit(row, seed)) return false
  if (seed.title && normalizedName(seed.title) !== normalizedName(row.title))
    return false
  return !(
    seed.duration &&
    (!row.length ||
      Math.abs(row.length / 1000 - seed.duration) >
        RECORDING_DURATION_TOLERANCE_SECONDS)
  )
}

function uniqueMatch(seed, response) {
  const rows = response?.recordings ?? []
  if (response.count > rows.length) return
  let matches = rows.filter(row => matchesRecording(seed, row))
  if (seed.album && matches.length > 1) {
    matches = matches.filter(row =>
      row.releases?.some(
        release => normalizedName(release.title) === normalizedName(seed.album),
      ),
    )
  }
  if (new Set(matches.map(row => row.id)).size !== 1) return
  const row = matches[0]
  return {
    recordingMbid: row.id,
    artistMbids: (row['artist-credit'] ?? [])
      .map(person => person.artist?.id)
      .filter(isMusicBrainzId),
  }
}

export function createMusicBrainz(options = {}) {
  const api = createTransport('MusicBrainz', options)
  const cache = new Map()
  let cachedBytes = 0
  function cacheResult(url, value) {
    const size = Buffer.byteLength(JSON.stringify(value))
    cachedBytes -= cache.get(url)?.size || 0
    cache.delete(url)
    while (
      cache.size >= METADATA_CACHE_LIMIT ||
      cachedBytes + size > METADATA_CACHE_BYTES
    ) {
      const [key, entry] = cache.entries().next().value
      cachedBytes -= entry.size
      cache.delete(key)
    }
    cache.set(url, { value, size, expires: Date.now() + METADATA_TTL })
    cachedBytes += size
  }

  async function lookup(path, params, signal) {
    const url = apiUrl(MUSICBRAINZ_ORIGIN, path, { ...params, fmt: 'json' })
    const hit = cache.get(url.href)
    signal?.throwIfAborted()
    if (hit && hit.expires > Date.now()) return hit.value

    await waitForMusicBrainz(signal)
    const value = await api.json(url, { signal })
    cacheResult(url.href, value)
    return value
  }

  return {
    lookup,
    async resolve(seed, signal) {
      if (!seed) return
      const mbid = recordingId(seed)
      if (mbid) return { ...seed, recordingMbid: mbid }
      const code = isrcOf(seed)
      const queries = []
      if (code) queries.push(`isrc:${code}`)
      if (seed.artist && seed.title)
        queries.push(
          `recording:${quoted(seed.title)} AND artist:${quoted(seed.artist)}`,
        )
      for (const query of queries) {
        const response = await lookup('recording', { query, limit: 50 }, signal)
        const match = uniqueMatch(seed, response)
        if (match)
          return {
            ...seed,
            ...match,
            artistMbids: [
              ...new Set([...(seed.artistMbids ?? []), ...match.artistMbids]),
            ],
          }
      }
      return seed
    },
  }
}
