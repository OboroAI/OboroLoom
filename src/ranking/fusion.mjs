import { normalizedName } from '../text.mjs'
import { preferenceScore } from './preferences.mjs'
import { sharedSimilarity } from './similarity.mjs'

export function trackAffinities(tracks, feedback, vectors, keys) {
  const liked = feedback
    .filter(track => track.rating === 'like')
    .slice(-20)
    .map(track => ({
      artist: normalizedName(track.artist),
      vector: track.historicalVectors ?? vectors.get(track.id) ?? {},
    }))

  if (!liked.length) return new Map()

  return new Map(
    tracks.map(track => {
      const artist = normalizedName(track.artist)
      const own = vectors.get(track.id) || {}

      const affinity =
        liked.reduce((sum, like) => {
          const similarity = sharedSimilarity(own, like.vector, keys)
          return (
            sum +
            (similarity ?? (like.artist && like.artist === artist ? 0.6 : 0))
          )
        }, 0) / liked.length

      return [track.id, affinity]
    }),
  )
}

function addRanking(ranks, items, weight) {
  const ordered = items
    .filter(item => Number.isFinite(item.value))
    .sort((a, b) => b.value - a.value)

  for (let start = 0; start < ordered.length; ) {
    let end = start + 1
    while (end < ordered.length && ordered[end].value === ordered[start].value)
      end++

    // Give every member of a tie its average rank regardless of source order.
    const contribution = weight / (20 + (start + 1 + end) / 2)
    for (let index = start; index < end; index++) {
      const id = ordered[index].id
      ranks.set(id, ranks.get(id) + contribution)
    }
    start = end
  }
}

function catalogSignal(track) {
  if (Number.isFinite(track.catalogScore)) return track.catalogScore

  const sourceRanks = Object.values(track.catalogRanks || {})
  if (!sourceRanks.length) return undefined

  return Math.max(
    0,
    ...sourceRanks
      .filter(rank => Number.isFinite(rank) && rank > 0)
      .map(rank => 1 / rank),
  )
}

export function fuseRankings(audio, keys, preferences, affinities) {
  const ranks = new Map(audio.map(track => [track.id, 0]))

  for (const key of keys) {
    addRanking(
      ranks,
      audio.map(track => ({ id: track.id, value: track.similarities?.[key] })),
      1,
    )
  }

  addRanking(
    ranks,
    audio.map(track => ({ id: track.id, value: catalogSignal(track) })),
    0.3,
  )

  if (Object.values(preferences).some(Boolean)) {
    const scores = audio.map(track => ({
      id: track.id,
      value: preferenceScore(track.acousticFeatures, preferences),
    }))
    if (new Set(scores.map(item => item.value)).size > 1)
      addRanking(ranks, scores, 0.35)
  }

  if (affinities) {
    addRanking(
      ranks,
      audio.map(track => ({ id: track.id, value: affinities.get(track.id) })),
      0.2,
    )
  }

  return ranks
}
