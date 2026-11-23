import { cosine, hasVocalAssessment, windowSimilarity } from '../ranking.mjs'
import { sourceWindows } from '../library/file-audio.mjs'
import { embedAudio, embeddingVersion } from './analysis.mjs'

async function analyzeCandidate(
  track,
  { analyzer, getCandidateAudio, session, signal },
) {
  const bytes = await getCandidateAudio(track, { signal })
  if (bytes == null) return

  const vectors = {}
  const similarities = {}
  let first
  let vocalFeatures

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

export async function tryCandidate(track, analysis, stats) {
  try {
    return await analyzeCandidate(track, analysis)
  } catch {
    analysis.signal?.throwIfAborted()
    stats.failedCount++
  }
}
