import {
  CANDIDATE_ALBUM_CAP_DIVISOR,
  CANDIDATE_ALBUM_MIN_CAP,
  CANDIDATE_ARTIST_CAP_DIVISOR,
  CANDIDATE_ARTIST_MIN_CAP,
  CANDIDATE_OVERFETCH_FACTOR,
  ONLINE_CATALOG_UNAVAILABLE,
  ONLINE_SOURCE,
  SHARED_RECORDING_FIELDS,
  SHARED_RECORDING_LIST_FIELDS,
} from '../constants/candidate-pool.mjs'
import { CATALOG_LIMIT, LOCAL_TRACKS_STATUS } from '../constants/catalog.mjs'
import { normalizedName } from '../text.mjs'
import { createCandidateExclusion } from './exclusions.mjs'
import { createRecordingIndex } from './recording-identity.mjs'

function trackWithRank(track, source, rank) {
  const local = source === LOCAL_TRACKS_STATUS.id
  const sources = (track.candidateSources ?? []).filter(name => name !== LOCAL_TRACKS_STATUS.id)
  if (local || !sources.length) sources.unshift(source)

  const catalogRanks = { ...track.catalogRanks }
  if (local || !Object.keys(catalogRanks).length) catalogRanks[source] = rank

  return { ...track, hasAudio: local && Boolean(track.hasAudio), candidateSources: sources, catalogRanks }
}

function mergeTrack(first, second) {
  const [primary, alternate] = second.hasAudio && !first.hasAudio ? [second, first] : [first, second]
  const track = { ...primary }

  for (const field of SHARED_RECORDING_FIELDS) {
    if (!track[field] && alternate[field]) track[field] = alternate[field]
  }
  for (const field of SHARED_RECORDING_LIST_FIELDS) {
    if (!alternate[field]?.length) continue
    track[field] = [...new Set([...(primary[field] ?? []), ...alternate[field]])]
  }

  track.candidateSources = [...new Set([...first.candidateSources, ...second.candidateSources])]
  track.catalogRanks = { ...first.catalogRanks }
  for (const [source, rank] of Object.entries(second.catalogRanks)) {
    track.catalogRanks[source] = Math.min(track.catalogRanks[source] ?? Infinity, rank)
  }

  return track
}

function registerCandidates(result, source, index, excluded) {
  const entries = []

  for (const [position, track] of result.tracks.entries()) {
    if (!track?.id || !track.artist || !track.title) continue

    const candidate = trackWithRank(track, source, position + 1)
    const duplicate = index.find(candidate)
    const entry = duplicate ?? { track: candidate, excluded: false }

    if (duplicate) entry.track = mergeTrack(entry.track, candidate)
    entry.excluded ||= excluded(candidate)

    index.add(candidate, entry)
    entries.push(entry)
  }

  return entries
}

function interleave(groups) {
  const remaining = groups.map(group => group.values())
  const ordered = new Set()

  for (;;) {
    const previousSize = ordered.size

    for (const group of remaining) {
      for (const entry of group) {
        if (entry.excluded || ordered.has(entry)) continue
        ordered.add(entry)
        break
      }
    }

    if (ordered.size === previousSize) return [...ordered].map(entry => entry.track)
  }
}

function fillCandidates(pool, { chosen, artists, albums }, limit, artistCap, albumCap) {
  for (const candidate of pool) {
    if (chosen.size >= limit) return
    if (chosen.has(candidate)) continue

    const { artist, album } = candidate
    if ((artists.get(artist) ?? 0) >= artistCap || (album && (albums.get(album) ?? 0) >= albumCap)) continue

    chosen.add(candidate)
    artists.set(artist, (artists.get(artist) ?? 0) + 1)
    if (album) albums.set(album, (albums.get(album) ?? 0) + 1)
  }
}

function chooseCandidates(tracks, limit, audioLimit) {
  const pool = tracks.map(track => {
    const artist = normalizedName(track.artist?.name ?? track.artist)
    const album = normalizedName(track.album)

    return { track, artist, album: album ? `${artist}:${album}` : '' }
  })

  const selection = { chosen: new Set(), artists: new Map(), albums: new Map() }
  const artistCap = Math.max(CANDIDATE_ARTIST_MIN_CAP, Math.ceil(limit / CANDIDATE_ARTIST_CAP_DIVISOR))
  const albumCap = Math.max(CANDIDATE_ALBUM_MIN_CAP, Math.ceil(limit / CANDIDATE_ALBUM_CAP_DIVISOR))

  // Reserve analysis slots before filling the remaining candidate budget in round-robin order.
  if (audioLimit > 0) {
    const withAudio = pool.filter(({ track }) => track.hasAudio)
    fillCandidates(withAudio, selection, audioLimit, artistCap, albumCap)
    fillCandidates(withAudio, selection, audioLimit, Infinity, Infinity)
  }

  fillCandidates(pool, selection, limit, artistCap, albumCap)
  fillCandidates(pool, selection, limit, Infinity, Infinity)

  return [...selection.chosen].map(({ track }) => track)
}

function scoreSelected(tracks, localIds, onlineSource) {
  const usedIds = new Set(localIds)

  return tracks.map((track, position) => {
    let id = track.id

    if (!track.candidateSources.includes(LOCAL_TRACKS_STATUS.id)) {
      while (usedIds.has(id)) id = `${onlineSource}:${id}`
      usedIds.add(id)
    }

    return { ...track, id, catalogScore: 1 / (position + 1) }
  })
}

async function searchOnline(online, options) {
  try {
    return await online.search(options)
  } catch {
    options.signal?.throwIfAborted()
    return { tracks: [], warnings: [ONLINE_CATALOG_UNAVAILABLE] }
  }
}

export function combineProviders({ local, online }) {
  return {
    async search(input = {}) {
      input.signal?.throwIfAborted()

      const limit = Math.max(0, Math.floor(input.limit ?? CATALOG_LIMIT))
      const options = { ...input, limit: limit * CANDIDATE_OVERFETCH_FACTOR }
      const [fromLocal, fromOnline] = await Promise.all([local.search(options), searchOnline(online, options)])
      input.signal?.throwIfAborted()

      const excluded = createCandidateExclusion({
        reference: input.reference ?? input.seed,
        excludeIdentities: input.excludeIdentities,
      })
      const localSource = LOCAL_TRACKS_STATUS.id
      const onlineSource = fromOnline.providers?.[0]?.id ?? ONLINE_SOURCE
      const index = createRecordingIndex()
      const groups = [
        registerCandidates(fromLocal, localSource, index, excluded),
        registerCandidates(fromOnline, onlineSource, index, excluded),
      ]

      const audioLimit = input.acoustic ? Math.min(input.analysisLimit ?? limit, limit) : 0
      const selected = chooseCandidates(interleave(groups), limit, audioLimit)
      const tracks = scoreSelected(selected, fromLocal.tracks.map(track => track?.id), onlineSource)

      return {
        tracks,
        providers: [...(fromLocal.providers ?? []), ...(fromOnline.providers ?? [])],
        warnings: [...new Set([...(fromLocal.warnings ?? []), ...(fromOnline.warnings ?? [])])],
      }
    },
  }
}
