import { createHash } from 'node:crypto'
import { makeFragment, validateFragment } from './audio.mjs'
import { SEARCH_DEPTHS, cosine, identity, matchesInstrumentalFilter, rankRecordings, windowSimilarity } from './ranking.mjs'

const MODELS = ['clap', 'music-clap']
const MAX_AUDIO_BYTES = 32 * 1024 * 1024
const GENRES = ['ambient', 'downtempo', 'trip hop', 'house', 'techno', 'drum and bass', 'trance', 'electronic', 'jazz', 'classical', 'piano', 'rock', 'progressive rock', 'metal', 'progressive metal', 'pop', 'hip hop', 'R&B', 'soul', 'funk', 'folk', 'acoustic', 'reggae']
const embeddingVersion = result => `${result.modelId}@${result.revision}:${result.embeddingVersion}`

function validateEmbedding(result, model, audioHash) {
  if (result?.model !== model || !result.modelId || !result.revision || !result.embeddingVersion ||
      result.dimension !== result.embedding?.length)
    throw new Error('Worker returned an incompatible embedding')
  cosine(result.embedding, result.embedding)
  if (audioHash && (result.audioSha256 !== audioHash || !result.analysis?.segments?.length ||
      !Number.isFinite(result.analysis.sourceDurationSeconds) ||
      !Number.isFinite(result.analysis.analyzedDurationSeconds) || result.analysis.analyzedDurationSeconds <= 0))
    throw new Error('Worker did not confirm the submitted audio')
  return result
}

export function createSearch({ worker, providers, getCandidateAudio, profileEnabled = true }) {
  if (!worker || typeof providers?.search !== 'function')
    throw new TypeError('Search requires a worker client and a candidate provider')

  async function embedAudio(audio, model, signal) {
    if (!(audio instanceof Uint8Array) || !audio.byteLength || audio.byteLength > MAX_AUDIO_BYTES)
      throw new TypeError('Audio must be a nonempty Uint8Array of at most 32 MiB')
    const sha256 = createHash('sha256').update(audio).digest('hex')
    const result = await worker.embedAudio(audio, model, { signal })
    return validateEmbedding(result, model, sha256)
  }

  async function soundProfile(reference, model, signal) {
    const ranked = []
    for (const genre of GENRES) {
      signal?.throwIfAborted()
      const result = validateEmbedding(await worker.embedText(`This is a ${genre} music track.`, model, { signal }), model)
      if (embeddingVersion(result) !== embeddingVersion(reference))
        throw new Error('Model version changed during genre profiling')
      ranked.push({ genre, score: cosine(reference.embedding, result.embedding) })
    }
    return ranked.sort((a, b) => b.score - a.score).slice(0, 3)
  }

  return async function search({
    text, audio, reference, fragment, catalogQuery = '', model = 'clap', depth = 'balanced',
    preferences = {}, diversity = 'balanced', excludeIdentities = [], signal,
  } = {}) {
    signal?.throwIfAborted()
    if (!MODELS.includes(model) || !Object.hasOwn(SEARCH_DEPTHS, depth))
      throw new TypeError('Unknown model or search depth')
    if (audio === undefined ? typeof text !== 'string' || !text.trim() || Array.from(text).length > 1000 || fragment
      : text !== undefined || !(audio instanceof Uint8Array) || !audio.byteLength || audio.byteLength > MAX_AUDIO_BYTES)
      throw new TypeError('Supply either a text description or reference audio with an optional fragment')

    if (fragment) validateFragment(fragment, reference?.duration)
    const budget = SEARCH_DEPTHS[depth]
    const health = await worker.health({ signal })
    if (health?.version !== 3 || health.models?.[model]?.enabled !== true || health.models[model].state === 'error')
      throw new Error(`Worker model ${model} is unavailable`)
    if (health.decoderAvailable === false && (audio || getCandidateAudio))
      throw new Error('The worker requires FFmpeg and ffprobe for audio')

    const queryAudio = fragment ? await makeFragment(audio, fragment, signal) : audio
    const query = queryAudio
      ? await embedAudio(queryAudio, model, signal)
      : validateEmbedding(await worker.embedText(text, model, { signal }), model)
    const explicitGenre = catalogQuery || preferences.genre || ''
    const profile = profileEnabled && !explicitGenre ? await soundProfile(query, model, signal) : undefined
    const exclusions = new Set(excludeIdentities)
    if (reference) exclusions.add(identity(reference))
    signal?.throwIfAborted()
    const found = await providers.search({
      seed: fragment ? undefined : reference,
      query: explicitGenre || query.normalizedText || reference?.genre || '',
      explicitGenre,
      profile,
      limit: budget.candidates,
      excludeIdentities: exclusions,
      signal,
    })

    const stats = { candidateCount: 0, analyzedCount: 0, failedCount: 0, budget: { ...budget } }
    const warnings = [...(found.warnings || [])]
    const ranked = [], vectors = new Map()
    const identities = new Set(exclusions), ids = new Set()
    for (const track of found.tracks.slice(0, budget.candidates)) {
      signal?.throwIfAborted()
      if (!track || typeof track.id !== 'string' || !track.id || !track.artist || !track.title) continue
      const key = identity(track)
      if (identities.has(key) || ids.has(track.id)) continue
      identities.add(key)
      ids.add(track.id)
      stats.candidateCount++

      const { id, artist, title, album, duration, recordingMbid, artistMbids, isrc, isrcs,
        candidateSources, catalogRanks, catalogScore } = track
      const result = { id, artist, title, album, duration, recordingMbid, artistMbids, isrc, isrcs,
        candidateSources, catalogRanks, catalogScore, matchType: 'catalog', score: null }
      if (getCandidateAudio && stats.analyzedCount < budget.analyze) {
        try {
          const bytes = await getCandidateAudio(track, { signal })
          if (bytes != null) {
            const vector = await embedAudio(bytes, model, signal)
            const version = embeddingVersion(vector)
            if (version !== embeddingVersion(query)) throw new Error('Model version changed during search')
            const score = cosine(query.embedding, vector.embedding)
            const similarity = windowSimilarity(query, vector)
            Object.assign(result, {
              score, matchType: 'audio', similarities: { [model]: similarity },
              acousticFeatures: vector.acousticFeatures, analysis: vector.analysis,
            })
            vectors.set(track.id, { [model]: { values: vector.embedding, version } })
            stats.analyzedCount++
          }
        } catch {
          signal?.throwIfAborted()
          stats.failedCount++
        }
      }
      if (preferences.vocals !== 'instrumental' || matchesInstrumentalFilter(result))
        ranked.push(result)
    }
    signal?.throwIfAborted()
    if (stats.failedCount) warnings.push(`Audio analysis failed for ${stats.failedCount} candidate(s).`)
    return {
      results: rankRecordings(ranked, { model, preferences, diversity, limit: budget.results, vectors }),
      model,
      profile,
      stats,
      warnings: [...new Set(warnings)].slice(0, 20),
      providers: found.providers || [],
    }
  }
}
