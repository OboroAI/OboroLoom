import {
  AUDIO_SOURCE_FIELDS,
  SHARED_RECORDING_FIELDS,
  SHARED_RECORDING_LIST_FIELDS,
} from '../constants/candidate-pool.mjs'
import { LOCAL_TRACKS_STATUS } from '../constants/catalog.mjs'

export function trackWithRank(track, source, rank) {
  const local = source === LOCAL_TRACKS_STATUS.id
  const sources = (track.candidateSources ?? []).filter(
    name => name !== LOCAL_TRACKS_STATUS.id,
  )
  if (local || !sources.length) sources.unshift(source)

  const catalogRanks = { ...track.catalogRanks }
  if (rank !== undefined && (local || !Object.keys(catalogRanks).length))
    catalogRanks[source] = rank

  return {
    ...track,
    hasAudio: Boolean(track.hasAudio && (local || track.audioSource)),
    candidateSources: sources,
    catalogRanks,
  }
}

function sourceLinks(track) {
  const links = Array.isArray(track.links) ? [...track.links] : []
  const url = track.sourceUrl || track.url
  if (url && !links.some(link => link.url === url))
    links.push({
      url,
      provider:
        track.provider ||
        (track.candidateSources?.[0]?.startsWith('listenbrainz-')
          ? 'musicbrainz'
          : 'source'),
      attribution: track.attribution,
      license: track.license,
      licenseUrl: track.licenseUrl,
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
  const keepLocalId =
    first.candidateSources.includes(LOCAL_TRACKS_STATUS.id) &&
    !second.candidateSources.includes(LOCAL_TRACKS_STATUS.id)
  const [primary, alternate] =
    second.hasAudio && !first.hasAudio && !keepLocalId
      ? [second, first]
      : [first, second]
  const track = { ...primary }
  // An open recording's license covers that file, not a locally owned edition.
  if (!track.hasAudio && alternate.audioSource) {
    for (const key of AUDIO_SOURCE_FIELDS) track[key] = alternate[key]
  }

  const links = [...sourceLinks(primary), ...sourceLinks(alternate)]
  if (links.length)
    track.links = [...new Map(links.map(link => [link.url, link])).values()]

  mergeMetadata(track, alternate)
  track.hasAudio = Boolean(first.hasAudio || second.hasAudio)
  track.candidateSources = [
    ...new Set([...first.candidateSources, ...second.candidateSources]),
  ]
  track.catalogRanks = { ...first.catalogRanks }
  for (const [source, rank] of Object.entries(second.catalogRanks)) {
    track.catalogRanks[source] = Math.min(
      track.catalogRanks[source] ?? Infinity,
      rank,
    )
  }

  return track
}

export function rankedTracks(tracks, source) {
  const ranked = []

  for (const [position, track] of tracks.entries()) {
    if (!track?.id || !track.artist || !track.title) continue

    ranked.push(trackWithRank(track, source, position + 1))
  }

  return ranked
}

export function isLibraryRecording(track) {
  return (
    track.provider === 'navidrome' ||
    track.candidateSources.includes(LOCAL_TRACKS_STATUS.id)
  )
}

export function canonicalTracks(groups) {
  const byTrack = new Map()

  for (const group of groups) {
    const canonical = group.reduce(mergeTrack)

    for (const track of group) byTrack.set(track, canonical)
  }

  return byTrack
}
