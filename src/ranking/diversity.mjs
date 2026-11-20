import { ARTIST_CAPS } from '../constants/ranking.mjs'
import { normalizedName } from '../text.mjs'
import { sharedSimilarity } from './similarity.mjs'

export function selectDiverseTracks(tracks, { diversity, limit, vectors, keys, fused }) {
  const candidates = tracks.map(track => {
    const artist = normalizedName(track.artist)
    return { track, artist, album: `${artist}:${normalizedName(track.album)}`, audio: track.matchType === 'audio' }
  })

  const chosen = []
  const artists = new Map()
  const albums = new Map()

  const artistCap = ARTIST_CAPS[diversity] || 3
  const artistPenalty = fused ? .003 : .015
  const redundancyPenalty = diversity === 'explore' ? .18 : .04
  const redundancyScale = fused ? .05 : 1

  const eligible = candidate => (artists.get(candidate.artist) || 0) < artistCap &&
    (!candidate.track.album || (albums.get(candidate.album) || 0) < 2)

  while (candidates.length && chosen.length < limit) {
    // Catalog entries are eligible once the available acoustic tier is exhausted.
    const hasAudio = candidates.some(candidate => candidate.audio && eligible(candidate))

    let bestIndex = -1
    let bestValue = -Infinity

    for (const [index, candidate] of candidates.entries()) {
      if ((hasAudio && !candidate.audio) || !eligible(candidate)) continue

      const { track, artist } = candidate
      let value = track.rankScore
      if (diversity !== 'close') {
        const own = vectors.get(track.id) || {}
        const redundancy = Math.max(0, ...chosen.map(previous =>
          sharedSimilarity(own, vectors.get(previous.id) || {}, keys) ?? 0))

        const penalty = (artists.get(artist) || 0) * artistPenalty + redundancyPenalty * redundancy * redundancyScale
        value -= penalty
      }

      if (value > bestValue) {
        bestIndex = index
        bestValue = value
      }
    }

    if (bestIndex < 0) break

    const [{ track, artist, album }] = candidates.splice(bestIndex, 1)
    artists.set(artist, (artists.get(artist) || 0) + 1)
    albums.set(album, (albums.get(album) || 0) + 1)
    chosen.push(track)
  }

  return chosen
}
