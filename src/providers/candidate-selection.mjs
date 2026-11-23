import {
  CANDIDATE_ALBUM_CAP_DIVISOR,
  CANDIDATE_ALBUM_MIN_CAP,
  CANDIDATE_ARTIST_CAP_DIVISOR,
  CANDIDATE_ARTIST_MIN_CAP,
} from '../constants/candidate-pool.mjs'
import { LOCAL_TRACKS_STATUS } from '../constants/catalog.mjs'
import { normalizedName } from '../text.mjs'

export function interleave(groups) {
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

function fillCandidates(
  pool,
  { chosen, artists, albums },
  limit,
  artistCap,
  albumCap,
) {
  for (const candidate of pool) {
    if (chosen.size >= limit) return
    if (chosen.has(candidate)) continue

    const { artist, album } = candidate
    if (
      (artists.get(artist) ?? 0) >= artistCap ||
      (album && (albums.get(album) ?? 0) >= albumCap)
    )
      continue

    chosen.add(candidate)
    artists.set(artist, (artists.get(artist) ?? 0) + 1)
    if (album) albums.set(album, (albums.get(album) ?? 0) + 1)
  }
}

export function chooseCandidates(tracks, limit, audioLimit) {
  const pool = tracks.map(track => {
    const artist = normalizedName(track.artist?.name ?? track.artist)
    const album = normalizedName(track.album)

    return { track, artist, album: album ? `${artist}:${album}` : '' }
  })

  const selection = { chosen: new Set(), artists: new Map(), albums: new Map() }
  const artistCap = Math.max(
    CANDIDATE_ARTIST_MIN_CAP,
    Math.ceil(limit / CANDIDATE_ARTIST_CAP_DIVISOR),
  )
  const albumCap = Math.max(
    CANDIDATE_ALBUM_MIN_CAP,
    Math.ceil(limit / CANDIDATE_ALBUM_CAP_DIVISOR),
  )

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

export function scoreSelected(tracks, localIds, onlineSource) {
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
