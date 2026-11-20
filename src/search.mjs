import { createHash } from 'node:crypto'
import { MAX_AUDIO_BYTES, makeFragment, validateFragment } from './audio.mjs'
import { SEARCH_DEPTHS, cosine, identity, matchesInstrumentalFilter, rankRecordings, windowSimilarity } from './ranking.mjs'

const WORKER_MODELS = ['clap', 'music-clap']
const GENRES = ['ambient', 'downtempo', 'trip hop', 'house', 'techno', 'drum and bass', 'trance', 'electronic', 'jazz', 'classical', 'piano', 'rock', 'progressive rock', 'metal', 'progressive metal', 'pop', 'hip hop', 'R&B', 'soul', 'funk', 'folk', 'acoustic', 'reggae']
const embeddingVersion = result => `${result.modelId}@${result.revision}:${result.embeddingVersion}`

function validateEmbedding(result, model, audioHash) {
  if (result?.model !== model || !result.modelId || !result.revision || !result.embeddingVersion ||
      result.dimension !== result.embedding?.length)
    throw new Error('Analyzer returned an incompatible embedding')
  cosine(result.embedding, result.embedding)
  if (audioHash && (result.audioSha256 !== audioHash || !result.analysis?.segments?.length ||
      !Number.isFinite(result.analysis.sourceDurationSeconds) ||
      !Number.isFinite(result.analysis.analyzedDurationSeconds) || result.analysis.analyzedDurationSeconds <= 0))
    throw new Error('Analyzer did not confirm the submitted audio')
  return result
}

export function createSearch({
  worker, analyzer = worker, tracks, providers = tracks,
  getCandidateAudio = tracks && providers === tracks ? tracks.readAudio?.bind(tracks) : undefined,
  rank = rankRecordings, profileEnabled = true,
} = {}) {
  if (typeof providers?.search !== 'function' || typeof rank !== 'function')
    throw new TypeError('Search requires a candidate provider and a ranking function')
  if (analyzer && (typeof analyzer.embedText !== 'function' || typeof analyzer.embedAudio !== 'function'))
    throw new TypeError('The analyzer must implement embedText and embedAudio')
  const legacyWorker = analyzer != null && analyzer === worker

  async function embedAudio(audio, model, signal) {
    if (!(audio instanceof Uint8Array) || !audio.byteLength || audio.byteLength > MAX_AUDIO_BYTES)
      throw new TypeError('Audio must be a nonempty Uint8Array of at most 32 MiB')
    const sha256 = createHash('sha256').update(audio).digest('hex')
    const result = await analyzer.embedAudio(audio, model, { signal })
    return validateEmbedding(result, model, sha256)
  }

  async function soundProfile(reference, model, signal) {
    const ranked = []
    for (const genre of GENRES) {
      signal?.throwIfAborted()
      const result = validateEmbedding(await analyzer.embedText(`This is a ${genre} music track.`, model, { signal }), model)
      if (embeddingVersion(result) !== embeddingVersion(reference))
        throw new Error('Model version changed during genre profiling')
      ranked.push({ genre, score: cosine(reference.embedding, result.embedding) })
    }
    return ranked.sort((a, b) => b.score - a.score).slice(0, 3)
  }

  return async function search({
    text, audio, reference, referenceId, fragment, catalogQuery = '', model = 'clap', depth = 'balanced',
    preferences = {}, diversity = 'balanced', excludeIdentities = [], signal,
  } = {}) {
    signal?.throwIfAborted()
    if (typeof model !== 'string' || !model.trim() || (legacyWorker && !WORKER_MODELS.includes(model)) ||
        !Object.hasOwn(SEARCH_DEPTHS, depth))
      throw new TypeError('Unknown model or search depth')
    if (referenceId !== undefined) {
      if (typeof referenceId !== 'string' || !referenceId || reference || typeof tracks?.get !== 'function')
        throw new TypeError('Use referenceId with a local track source')
      reference = await tracks.get(referenceId, { signal })
      if (!reference) throw new Error(`Unknown local reference track: ${referenceId}`)
      if (analyzer && text === undefined && audio === undefined) {
        audio = await tracks.readAudio?.(reference, { signal })
        if (audio == null) throw new Error('The local reference track has no audio')
      }
    }
    const hasAudio = audio !== undefined
    const hasText = text !== undefined
    if (hasAudio && !analyzer) throw new TypeError('Reference audio requires an analyzer')
    if ((hasText && (typeof text !== 'string' || !text.trim() || Array.from(text).length > 1000)) ||
        (hasAudio && (hasText || !(audio instanceof Uint8Array) || !audio.byteLength || audio.byteLength > MAX_AUDIO_BYTES)) ||
        (fragment && !hasAudio) || (!hasText && !hasAudio && (analyzer || (!reference && !catalogQuery))))
      throw new TypeError('Supply a text description, reference audio with an optional fragment, or a local track ID')
    if (fragment) validateFragment(fragment, reference?.duration)
    const budget = SEARCH_DEPTHS[depth]
    const health = await analyzer?.health?.({ signal })
    const availableModel = health?.models?.[model]
    if ((legacyWorker && (health?.version !== 3 || availableModel?.enabled !== true)) ||
        (health?.models && (!availableModel || availableModel.enabled === false || availableModel.state === 'error')))
      throw new Error(`Analyzer model ${model} is unavailable`)
    if (health?.decoderAvailable === false && (hasAudio || getCandidateAudio))
      throw new Error('The analyzer requires FFmpeg and ffprobe for audio')
    const queryAudio = fragment
      ? await (analyzer.makeFragment
        ? analyzer.makeFragment(audio, fragment, { signal })
        : makeFragment(audio, fragment, signal))
      : audio
    const query = analyzer && (queryAudio
      ? await embedAudio(queryAudio, model, signal)
      : validateEmbedding(await analyzer.embedText(text, model, { signal }), model))
    const explicitGenre = catalogQuery || preferences.genre || ''
    const profile = query && profileEnabled && !explicitGenre ? await soundProfile(query, model, signal) : undefined
    const exclusions = new Set(excludeIdentities)
    if (reference) exclusions.add(identity(reference))
    signal?.throwIfAborted()
    const found = await providers.search({
      seed: fragment ? undefined : reference,
      query: explicitGenre || query?.normalizedText || (!legacyWorker ? text : '') || reference?.genre || '',
      explicitGenre,
      profile,
      acoustic: Boolean(query && getCandidateAudio),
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

      const { id, artist, title, album, genre, duration, recordingMbid, artistMbids, isrc, isrcs,
        candidateSources, catalogRanks, catalogScore } = track
      const result = { id, artist, title, album, ...(genre !== undefined && { genre }), duration, recordingMbid, artistMbids, isrc, isrcs,
        candidateSources, catalogRanks, catalogScore, matchType: 'catalog', score: null }
      if (query && getCandidateAudio && stats.analyzedCount < budget.analyze) {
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
    const results = await rank(ranked, { model, preferences, diversity, limit: budget.results, vectors, signal })
    signal?.throwIfAborted()
    return {
      results,
      model: query ? model : undefined,
      profile,
      stats,
      warnings: [...new Set(warnings)].slice(0, 20),
      providers: found.providers || [],
    }
  }
}
