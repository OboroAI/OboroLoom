import {
  ARTIST_CAPS,
  DIVERSITY_SCORE_SCALES,
  REDUNDANCY_PENALTIES,
} from '../constants/ranking.mjs'
import { normalizedName } from '../text.mjs'
import { sharedSimilarity } from './similarity.mjs'

function candidateScore(
  candidate,
  { diversity, chosen, artists, vectors, keys },
) {
  const { track, artist, scale } = candidate
  if (diversity === 'close') return track.rankScore

  const own = vectors.get(track.id) || {}
  const redundancy = Math.max(
    0,
    ...chosen.map(
      previous =>
        sharedSimilarity(own, vectors.get(previous.id) || {}, keys) ?? 0,
    ),
  )
  const redundancyPenalty =
    REDUNDANCY_PENALTIES[diversity] ?? REDUNDANCY_PENALTIES.balanced
  const penalty =
    (artists.get(artist) || 0) * scale.artistPenalty +
    redundancyPenalty * redundancy * scale.redundancyScale

  return track.rankScore - penalty
}

function bestCandidate(candidates, eligible, hasAudio, scoring) {
  let bestIndex = -1
  let bestValue = -Infinity

  for (const [index, candidate] of candidates.entries()) {
    if ((hasAudio && !candidate.audio) || !eligible(candidate)) continue

    const value = candidateScore(candidate, scoring)

    if (value > bestValue) {
      bestIndex = index
      bestValue = value
    }
  }

  return bestIndex
}

export function selectDiverseTracks(
  tracks,
  { diversity, limit, vectors, keys, fused },
) {
  const candidates = tracks.map(track => {
    const artist = normalizedName(track.artist)
    const audio = track.matchType === 'audio'
    const scale =
      fused && audio
        ? DIVERSITY_SCORE_SCALES.fused
        : DIVERSITY_SCORE_SCALES.standard

    return {
      track,
      artist,
      album: `${artist}:${normalizedName(track.album)}`,
      audio,
      scale,
    }
  })

  const chosen = []
  const artists = new Map()
  const albums = new Map()

  const artistCap = ARTIST_CAPS[diversity] || 3
  const eligible = candidate =>
    (artists.get(candidate.artist) || 0) < artistCap &&
    (!candidate.track.album || (albums.get(candidate.album) || 0) < 2)

  while (candidates.length && chosen.length < limit) {
    // Catalog entries are eligible once the available acoustic tier is exhausted.
    const hasAudio = candidates.some(
      candidate => candidate.audio && eligible(candidate),
    )

    const bestIndex = bestCandidate(candidates, eligible, hasAudio, {
      diversity,
      chosen,
      artists,
      vectors,
      keys,
    })

    if (bestIndex < 0) break

    const [{ track, artist, album }] = candidates.splice(bestIndex, 1)
    artists.set(artist, (artists.get(artist) || 0) + 1)
    albums.set(album, (albums.get(album) || 0) + 1)
    chosen.push(track)
  }

  return chosen
}
