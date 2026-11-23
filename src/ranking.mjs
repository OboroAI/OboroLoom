import { selectDiverseTracks } from './ranking/diversity.mjs'
import { fuseRankings, trackAffinities } from './ranking/fusion.mjs'
import { matchesInstrumentalFilter } from './ranking/preferences.mjs'
import { normalizedName } from './text.mjs'

export { SEARCH_DEPTHS } from './constants/search.mjs'
export {
  hasVocalAssessment,
  matchesInstrumentalFilter,
  preferenceScore,
} from './ranking/preferences.mjs'
export { cosine, windowSimilarity } from './ranking/similarity.mjs'
export { normalizedName } from './text.mjs'

export function identity(track) {
  return `${normalizedName(track.artist?.name || track.artist)}:${normalizedName(track.title || track.name)}`
}

export function rankRecordings(
  tracks,
  {
    model,
    diversity = 'balanced',
    limit = 24,
    preferences = {},
    feedback = [],
    vectors = new Map(),
  } = {},
) {
  if (preferences.vocals === 'instrumental') {
    tracks = tracks.filter(matchesInstrumentalFilter)

    // Eligibility must leave the score tied to the reference similarity.
    preferences = { ...preferences, vocals: '' }
  }

  const audio = tracks.filter(track => track.matchType === 'audio')
  const keys = [
    ...new Set(audio.flatMap(track => Object.keys(track.similarities || {}))),
  ]

  const affinities = trackAffinities(audio, feedback, vectors, keys)
  // Uninformative likes should leave the score scale and rankings alone.
  const hasAffinity = new Set(affinities.values()).size > 1

  const fused =
    model === 'hybrid' ||
    Object.values(preferences).some(Boolean) ||
    hasAffinity
  const audioRanks = fused
    ? fuseRankings(
        audio,
        keys,
        preferences,
        hasAffinity ? affinities : undefined,
      )
    : null

  const candidates = tracks
    .map(track => {
      const audioRank =
        track.matchType === 'audio' ? audioRanks?.get(track.id) : undefined
      const rankScore =
        audioRank ??
        track.similarities?.[model] ??
        track.score ??
        track.catalogScore ??
        0

      return { ...track, rankScore }
    })
    .sort(
      (a, b) =>
        Number(b.matchType === 'audio') - Number(a.matchType === 'audio') ||
        b.rankScore - a.rankScore,
    )

  return selectDiverseTracks(candidates, {
    diversity,
    limit,
    vectors,
    keys,
    fused,
  })
}
