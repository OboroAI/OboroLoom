import { SEARCH_RESULT_FIELDS } from '../constants/search.mjs'
import { groupCandidates } from '../providers/exclusions.mjs'
import {
  cosine,
  hasVocalAssessment,
  matchesInstrumentalFilter,
  windowSimilarity,
} from '../ranking.mjs'
import { sourceWindows } from '../library/file-audio.mjs'
import { embedAudio, embeddingVersion } from './analysis.mjs'

function catalogResult(track) {
  const result = { matchType: 'catalog', score: null }
  for (const key of SEARCH_RESULT_FIELDS) {
    if (track[key] !== undefined) result[key] = track[key]
  }

  return result
}

async function analyzeCandidate(
  track,
  { analyzer, getCandidateAudio, session, signal },
) {
  const bytes = await getCandidateAudio(track, { signal })
  if (bytes == null) return
  const vectors = {},
    similarities = {}
  let first, vocalFeatures
  for (const [name, context] of session.contexts) {
    const vector = await embedAudio(analyzer, bytes, name, signal, context)
    first ??= vector
    if (hasVocalAssessment(vector.acousticFeatures))
      vocalFeatures = vector.acousticFeatures.vocals
    const query = session.queries.get(name)
    if (!query) continue
    similarities[name] = windowSimilarity(query, vector)
    vectors[name] = {
      values: vector.embedding,
      version: embeddingVersion(vector),
    }
  }

  const sampled = bytes[sourceWindows]
  const analysis = sampled
    ? {
        ...first.analysis,
        segments: sampled.windows,
        sourceDurationSeconds: sampled.duration,
      }
    : first.analysis
  return {
    match: {
      matchType: 'audio',
      score:
        session.queries.size === 1
          ? cosine(session.primary.embedding, first.embedding)
          : null,
      similarities,
      acousticFeatures: vocalFeatures
        ? { ...first.acousticFeatures, vocals: vocalFeatures }
        : first.acousticFeatures,
      analysis,
    },
    vectors,
  }
}

async function tryCandidate(track, analysis, stats) {
  try {
    return await analyzeCandidate(track, analysis)
  } catch {
    analysis.signal?.throwIfAborted()
    stats.failedCount++
  }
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
