import { createCandidateExclusion } from '../providers/exclusions.mjs'
import { createRecordingIndex } from '../providers/recording-identity.mjs'
import { cosine, matchesInstrumentalFilter, windowSimilarity } from '../ranking.mjs'
import { embedAudio, embeddingVersion } from './analysis.mjs'

function catalogResult(track) {
  const {
    id, artist, title, album, genre, duration, recordingMbid, artistMbids, isrc, isrcs,
    candidateSources, catalogRanks, catalogScore, provider, url,
  } = track

  return {
    id, artist, title, album, ...(genre !== undefined && { genre }), duration,
    recordingMbid, artistMbids, isrc, isrcs, candidateSources, catalogRanks, catalogScore,
    ...(provider && { provider }), ...(url && { url }),
    matchType: 'catalog', score: null,
  }
}

async function analyzeCandidate(track, { analyzer, getCandidateAudio, query, model, signal }) {
  const bytes = await getCandidateAudio(track, { signal })
  if (bytes == null) return

  const vector = await embedAudio(analyzer, bytes, model, signal)
  const version = embeddingVersion(vector)
  if (version !== embeddingVersion(query)) throw new Error('Model version changed during search')

  return {
    match: {
      score: cosine(query.embedding, vector.embedding),
      matchType: 'audio',
      similarities: { [model]: windowSimilarity(query, vector) },
      acousticFeatures: vector.acousticFeatures,
      analysis: vector.analysis,
    },
    vector: { [model]: { values: vector.embedding, version } },
  }
}

function selectCandidates(tracks, { limit, reference, excludeIdentities, signal }) {
  const isExcluded = createCandidateExclusion({ reference, excludeIdentities })
  const recordings = createRecordingIndex()
  const ids = new Set()
  const selected = []

  for (const track of tracks) {
    signal?.throwIfAborted()
    if (selected.length >= limit) break

    if (!track || typeof track.id !== 'string' || !track.id || !track.artist || !track.title) continue
    if (ids.has(track.id) || isExcluded(track)) continue

    const duplicate = recordings.find(track)
    if (duplicate) {
      recordings.add(track, duplicate)
      continue
    }

    recordings.add(track)
    ids.add(track.id)
    selected.push(track)
  }

  return selected
}

export async function collectCandidates(tracks, { budget, reference, excludeIdentities, preferences, ...analysis }) {
  const { query, getCandidateAudio, signal } = analysis
  const selected = selectCandidates(tracks, { limit: budget.candidates, reference, excludeIdentities, signal })

  const stats = { candidateCount: selected.length, analyzedCount: 0, failedCount: 0, budget: { ...budget } }
  const candidates = []
  const vectors = new Map()

  for (const track of selected) {
    signal?.throwIfAborted()
    let result = catalogResult(track)
    if (query && getCandidateAudio && stats.analyzedCount < budget.analyze) {
      try {
        const analyzed = await analyzeCandidate(track, analysis)
        if (analyzed) {
          result = { ...result, ...analyzed.match }
          vectors.set(track.id, analyzed.vector)
          stats.analyzedCount++
        }
      } catch {
        signal?.throwIfAborted()
        stats.failedCount++
      }
    }

    if (preferences.vocals !== 'instrumental' || matchesInstrumentalFilter(result)) candidates.push(result)
  }

  return { candidates, vectors, stats }
}
