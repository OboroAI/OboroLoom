import { recordingId } from '../musicbrainz.mjs'
import { similarRecordings } from './similar.mjs'
import { isMusicBrainzId } from './recordings.mjs'
import { problem, warning } from './response.mjs'

export function seedArtistMbid(seed) {
  const values = [
    seed?.mbzArtistId,
    seed?.artistMbid,
    seed?.musicBrainzArtistId,
    ...(Array.isArray(seed?.artistMbids) ? seed.artistMbids : []),
    ...(Array.isArray(seed?.participants?.artist)
      ? seed.participants.artist.map(value => value?.mbzArtistId)
      : []),
  ]
  return values.find(isMusicBrainzId)?.toLowerCase()
}

function interleave(groups) {
  const result = []
  const height = Math.max(0, ...groups.map(group => group.length))
  for (let row = 0; row < height; row++) {
    for (const group of groups) {
      if (group[row]) result.push(group[row])
    }
  }

  return result
}

function recordingRows(rows, limit) {
  return rows
    .slice(0, limit)
    .filter(row => isMusicBrainzId(row?.recording_mbid))
}

async function artistRadio(request, artistMbid, limit, signal) {
  const data = await request(
    `/1/lb-radio/artist/${artistMbid}`,
    {
      mode: 'medium',
      max_similar_artists: Math.min(12, Math.max(4, Math.ceil(limit / 4))),
      max_recordings_per_artist: 4,
      pop_begin: 0,
      pop_end: 100,
    },
    signal,
  )

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw problem('ListenBrainz: неверный формат artist radio.')
  }

  const artists = Object.entries(data)
    .filter(([id]) => isMusicBrainzId(id))
    .slice(0, 16)
  const groups = artists.map(([, rows]) => {
    if (!Array.isArray(rows))
      throw problem('ListenBrainz: неверный формат artist radio.')

    return recordingRows(rows, 8)
  })

  return {
    source: 'listenbrainz-artist',
    rows: interleave(groups).slice(0, limit),
  }
}

async function artistRadioByRecording(request, recording, limit, signal) {
  const metadata = await request(
    '/1/metadata/recording/',
    { recording_mbids: recording, inc: 'artist' },
    signal,
  )
  const artist = metadata?.[recording]?.artist?.artists?.find(row =>
    isMusicBrainzId(row?.artist_mbid),
  )
  return artist
    ? artistRadio(request, artist.artist_mbid, limit, signal)
    : { source: 'listenbrainz-artist', rows: [] }
}

async function tagRadio(request, tag, limit, signal) {
  const data = await request(
    '/1/lb-radio/tags',
    {
      tag,
      operator: 'OR',
      count: limit,
      pop_begin: 0,
      pop_end: 100,
    },
    signal,
  )

  if (!Array.isArray(data))
    throw problem('ListenBrainz: неверный формат tag radio.')

  return { source: `listenbrainz-tag:${tag}`, rows: recordingRows(data, limit) }
}

function mergeGroups(groups, limit) {
  // Sorting makes source quotas stable even when requests finish out of order.
  groups.sort((a, b) => a.source.localeCompare(b.source))
  const ranked = groups.map(({ rows, source }) =>
    rows.map((row, index) => ({
      recordingMbid: row.recording_mbid.toLowerCase(),
      source,
      rank: index + 1,
    })),
  )

  const seen = new Map()
  for (const { recordingMbid, source, rank } of interleave(ranked)) {
    if (!seen.has(recordingMbid)) {
      seen.set(recordingMbid, {
        recordingMbid,
        candidateSources: [],
        catalogRanks: {},
      })
    }

    const entry = seen.get(recordingMbid)
    if (!entry.candidateSources.includes(source))
      entry.candidateSources.push(source)
    entry.catalogRanks[source] = Math.min(
      entry.catalogRanks[source] || Infinity,
      rank,
    )
  }

  return [...seen.values()].slice(0, limit)
}

export async function loadRadio(request, { seed, tags, limit, signal }) {
  const artistMbid = seedArtistMbid(seed)
  const groups = []
  const requests = []

  const collect = pending => {
    requests.push(pending.then(group => groups.push(group)))
  }

  const recording = recordingId(seed)
  if (recording) collect(similarRecordings(request, recording, limit, signal))
  if (artistMbid) collect(artistRadio(request, artistMbid, limit, signal))
  else if (recording)
    collect(artistRadioByRecording(request, recording, limit, signal))
  for (const tag of tags) collect(tagRadio(request, tag, limit, signal))

  const warnings = []
  for (const result of await Promise.allSettled(requests)) {
    if (result.status === 'fulfilled') continue
    signal?.throwIfAborted()
    warnings.push(
      warning(
        result.reason,
        'ListenBrainz: не удалось получить часть радиоподбора.',
      ),
    )
  }

  if (!recording && !artistMbid && seed?.artist && !tags.length) {
    warnings.push(
      'ListenBrainz: для artist radio нужен MusicBrainz ID исполнителя; подходящих жанров для tag radio нет.',
    )
  }

  return { selected: mergeGroups(groups, limit), warnings }
}
