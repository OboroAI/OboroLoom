import { cosine, identity, matchesInstrumentalFilter, windowSimilarity } from '../ranking.mjs'
import { embedAudio, embeddingVersion } from './analysis.mjs'

function catalogResult(track) {
  const {
    id, artist, title, album, genre, duration, recordingMbid, artistMbids, isrc, isrcs,
    candidateSources, catalogRanks, catalogScore,
  } = track

  return {
    id, artist, title, album, ...(genre !== undefined && { genre }), duration,
    recordingMbid, artistMbids, isrc, isrcs, candidateSources, catalogRanks, catalogScore,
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

export async function collectCandidates(tracks, { budget, excludeIdentities, preferences, ...analysis }) {
  const { query, getCandidateAudio, signal } = analysis

  const stats = { candidateCount: 0, analyzedCount: 0, failedCount: 0, budget: { ...budget } }

  const identities = new Set(excludeIdentities)
  const ids = new Set()

  const candidates = []
  const vectors = new Map()

  for (const track of tracks.slice(0, budget.candidates)) {
    signal?.throwIfAborted()

    if (!track || typeof track.id !== 'string' || !track.id || !track.artist || !track.title) continue

    const key = identity(track)
    if (identities.has(key) || ids.has(track.id)) continue
    identities.add(key)
    ids.add(track.id)
    stats.candidateCount++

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
