import {
  AUDIO_SOURCE_FIELDS,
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
import { CANONICAL_CANDIDATES, CATALOG_LIMIT, LOCAL_TRACKS_STATUS } from '../constants/catalog.mjs'
import { normalizedName } from '../text.mjs'
import { groupCandidates } from './exclusions.mjs'

function trackWithRank(track, source, rank) {
  const local = source === LOCAL_TRACKS_STATUS.id
  const sources = (track.candidateSources ?? []).filter(name => name !== LOCAL_TRACKS_STATUS.id)
  if (local || !sources.length) sources.unshift(source)

  const catalogRanks = { ...track.catalogRanks }
  if (rank !== undefined && (local || !Object.keys(catalogRanks).length)) catalogRanks[source] = rank

  return { ...track, hasAudio: Boolean(track.hasAudio && (local || track.audioSource)), candidateSources: sources, catalogRanks }
}

function sourceLinks(track) {
  const links = Array.isArray(track.links) ? [...track.links] : []
  const url = track.sourceUrl || track.url
  if (url && !links.some(link => link.url === url)) links.push({
    url, provider: track.provider || (track.candidateSources?.[0]?.startsWith('listenbrainz-') ? 'musicbrainz' : 'source'),
    attribution: track.attribution, license: track.license, licenseUrl: track.licenseUrl,
  })
  return links
}

function mergeMetadata(track, alternate) {
  for (const field of SHARED_RECORDING_FIELDS) {
    if (!track[field] && alternate[field]) track[field] = alternate[field]
  }
  for (const field of SHARED_RECORDING_LIST_FIELDS) {
    if (!alternate[field]?.length) continue
    track[field] = [...new Set([...(track[field] ?? []), ...alternate[field]])]
  }

}

function mergeTrack(first, second) {
  const keepLocalId = first.candidateSources.includes(LOCAL_TRACKS_STATUS.id) && !second.candidateSources.includes(LOCAL_TRACKS_STATUS.id)
  const [primary, alternate] = second.hasAudio && !first.hasAudio && !keepLocalId ? [second, first] : [first, second]
  const track = { ...primary }
  // An open recording's license covers that file, not a locally owned edition.
  if (!track.hasAudio && alternate.audioSource) {
    for (const key of AUDIO_SOURCE_FIELDS) track[key] = alternate[key]
  }
  const links = [...sourceLinks(primary), ...sourceLinks(alternate)]
  if (links.length) track.links = [...new Map(links.map(link => [link.url, link])).values()]

  mergeMetadata(track, alternate)
  track.hasAudio = Boolean(first.hasAudio || second.hasAudio)
  track.candidateSources = [...new Set([...first.candidateSources, ...second.candidateSources])]
  track.catalogRanks = { ...first.catalogRanks }
  for (const [source, rank] of Object.entries(second.catalogRanks)) {
    track.catalogRanks[source] = Math.min(track.catalogRanks[source] ?? Infinity, rank)
  }

  return track
}

function rankedTracks(tracks, source) {
  const ranked = []

  for (const [position, track] of tracks.entries()) {
    if (!track?.id || !track.artist || !track.title) continue

    ranked.push(trackWithRank(track, source, position + 1))
  }

  return ranked
}

function isLibraryRecording(track) {
  return track.provider === 'navidrome' || track.candidateSources.includes(LOCAL_TRACKS_STATUS.id)
}

async function findAdditionalLocalTracks(local, localTracks, onlineTracks, signal) {
  if (!local.findRecordings) return []

  const ids = new Set(localTracks.map(track => track.id))
  const additional = []

  for (const candidate of onlineTracks) {
    signal?.throwIfAborted()
    const matches = await local.findRecordings(candidate, { signal })

    for (const track of matches) {
      if (ids.has(track.id)) continue

      ids.add(track.id)
      additional.push(trackWithRank(track, LOCAL_TRACKS_STATUS.id))
    }
  }

  return additional
}

function canonicalTracks(groups) {
  const byTrack = new Map()

  for (const group of groups) {
    const canonical = group.reduce(mergeTrack)

    for (const track of group) byTrack.set(track, canonical)
  }

  return byTrack
}

function interleave(groups) {
  const remaining = groups.map(group => group.values())
  const ordered = new Set()

  for (;;) {
    const previousSize = ordered.size

    for (const group of remaining) {
      for (const track of group) {
        if (ordered.has(track)) continue
        ordered.add(track)
        break
      }
    }

    if (ordered.size === previousSize) return [...ordered]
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
      const options = {
        ...input, limit: limit * CANDIDATE_OVERFETCH_FACTOR, reference: null, excludeIdentities: new Set(),
      }
      const [fromLocal, fromOnline] = await Promise.all([local.search(options), searchOnline(online, options)])
      input.signal?.throwIfAborted()

      const onlineSource = fromOnline.providers?.[0]?.id ?? ONLINE_SOURCE
      const localTracks = rankedTracks(fromLocal.tracks, LOCAL_TRACKS_STATUS.id)
      const onlineTracks = rankedTracks(fromOnline.tracks, onlineSource)
      const additionalLocal = await findAdditionalLocalTracks(local, localTracks, onlineTracks, input.signal)
      input.signal?.throwIfAborted()

      const recordings = groupCandidates([...localTracks, ...additionalLocal, ...onlineTracks], {
        reference: input.reference && input.reference !== input.seed ? input.reference : fromOnline.resolvedSeed ?? input.reference ?? input.seed,
        excludeIdentities: input.excludeIdentities,
      })
      const eligible = input.hideLibrary
        ? recordings.filter(group => !group.some(isLibraryRecording))
        : recordings
      const canonical = canonicalTracks(eligible)
      // Local matches outside the search results keep their online candidate's position.
      const groups = [localTracks, onlineTracks].map(group => group.map(track => canonical.get(track)).filter(Boolean))

      const audioLimit = input.acoustic ? Math.min(input.analysisLimit ?? limit, limit) : 0
      const selected = chooseCandidates(interleave(groups), limit, audioLimit)
      const localIds = [...localTracks, ...additionalLocal].map(track => track.id)
      const tracks = scoreSelected(selected, localIds, onlineSource)

      return {
        [CANONICAL_CANDIDATES]: true,
        tracks,
        providers: [...(fromLocal.providers ?? []), ...(fromOnline.providers ?? [])],
        warnings: [...new Set([...(fromLocal.warnings ?? []), ...(fromOnline.warnings ?? [])])],
      }
    },
  }
}
