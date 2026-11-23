import { SEARCH_RESULT_FIELDS } from '../constants/search.mjs'
import { groupCandidates } from '../providers/exclusions.mjs'
import { hasVocalAssessment, matchesInstrumentalFilter } from '../ranking.mjs'
import { tryCandidate } from './candidate-analysis.mjs'

function catalogResult(track) {
  const result = { matchType: 'catalog', score: null }
  for (const key of SEARCH_RESULT_FIELDS) {
    if (track[key] !== undefined) result[key] = track[key]
  }

  return result
}

function selectCandidates(
  tracks,
  { limit, canonical, reference, excludeIdentities, signal },
) {
  const valid = tracks.filter(
    track =>
      typeof track?.id === 'string' && track.id && track.artist && track.title,
  )
  const candidates = canonical
    ? valid
    : groupCandidates(valid, { reference, excludeIdentities }).map(
        group => group[0],
      )
  const ids = new Set(),
    selected = []
  for (const track of candidates) {
    signal?.throwIfAborted()
    if (selected.length >= limit) break
    if (ids.has(track.id)) continue
    ids.add(track.id)
    selected.push(track)
  }

  return selected
}

function candidateStats(selected, budget) {
  const bySource = Object.create(null)
  for (const track of selected) {
    for (const name of new Set(
      track.candidateSources || [track.provider || 'catalog'],
    ))
      bySource[name] = (bySource[name] || 0) + 1
  }

  return {
    candidateCount: selected.length,
    analyzedCount: 0,
    failedCount: 0,
    unknownVocals: 0,
    bySource,
    budget: { ...budget },
  }
}

export async function collectCandidates(
  tracks,
  {
    canonical,
    budget,
    reference,
    excludeIdentities,
    preferences,
    progress,
    ...analysis
  },
) {
  const { session, getCandidateAudio, signal } = analysis
  const selected = selectCandidates(tracks, {
    limit: budget.candidates,
    canonical,
    reference,
    excludeIdentities,
    signal,
  })

  const stats = candidateStats(selected, budget)
  const candidates = [],
    vectors = new Map()
  const instrumental = preferences.vocals === 'instrumental'
  const canAnalyze = session.primary && getCandidateAudio
  progress('analysis', 'Checking candidate recordings', 0, selected.length)

  for (const [i, track] of selected.entries()) {
    signal?.throwIfAborted()
    let result = catalogResult(track)
    if (canAnalyze && stats.analyzedCount < budget.analyze) {
      const analyzed = await tryCandidate(track, analysis, stats)
      if (analyzed) {
        result = { ...result, ...analyzed.match }
        vectors.set(track.id, analyzed.vectors)
        stats.analyzedCount++
      }
    }
    if (instrumental && !hasVocalAssessment(result.acousticFeatures))
      stats.unknownVocals++
    if (!instrumental || matchesInstrumentalFilter(result))
      candidates.push(result)
    progress(
      'analysis',
      'Checking candidate recordings',
      i + 1,
      selected.length,
    )
  }

  return { candidates, vectors, stats }
}
