import { createHash } from 'node:crypto'
import { requireAudioBytes } from '../audio.mjs'
import { PROFILE_GENRES } from '../constants/search.mjs'
import { cosine } from '../ranking.mjs'

export function embeddingVersion(result) {
  return `${result.modelId}@${result.revision}:${result.embeddingVersion}`
}

export function modelVersion(spec) {
  if (spec?.id && spec.revision && spec.embeddingVersion)
    return embeddingVersion({ ...spec, modelId: spec.id })
}

function validateEmbedding(result, model) {
  if (
    result?.model !== model ||
    !result.modelId ||
    !result.revision ||
    !result.embeddingVersion ||
    result.dimension !== result.embedding?.length
  )
    throw new Error('Analyzer returned an incompatible embedding')
  cosine(result.embedding, result.embedding)
  for (const segment of result.segmentEmbeddings || [])
    cosine(result.embedding, segment.embedding)
  return result
}

function validateAudio(result, model, sha256) {
  validateEmbedding(result, model)
  const { analysis } = result
  if (
    result.audioSha256 !== sha256 ||
    !analysis?.segments?.length ||
    !Number.isFinite(analysis.sourceDurationSeconds) ||
    analysis.sourceDurationSeconds <= 0 ||
    !Number.isFinite(analysis.analyzedDurationSeconds) ||
    analysis.analyzedDurationSeconds <= 0 ||
    !analysis.segments.every(
      segment =>
        Number.isFinite(segment?.startSeconds) && segment.startSeconds >= 0,
    )
  ) {
    throw new Error('Analyzer did not confirm the submitted audio')
  }

  return result
}

export async function checkAnalyzer(
  analyzer,
  { model, legacyWorker, needsDecoder, signal },
) {
  const health = await analyzer?.health?.({ signal })
  const availableModel = health?.models?.[model]
  if (
    (legacyWorker &&
      (health?.version !== 3 || availableModel?.enabled !== true)) ||
    (health?.models && (!availableModel || availableModel.enabled === false))
  ) {
    throw new Error(`Analyzer model ${model} is unavailable`)
  }
  if (health?.decoderAvailable === false && needsDecoder)
    throw new Error('The analyzer requires FFmpeg and ffprobe for audio')
  return availableModel
}

async function cached(
  { cache, version, metrics },
  { kind, id, model, validate, compute, signal },
) {
  const key = [kind, model, version, id]
  if (version && cache) {
    const hit = await cache.get(key, value => {
      if (embeddingVersion(value) === version) return validate(value)
    })
    signal?.throwIfAborted()
    if (hit) {
      if (metrics) metrics.cacheHits++
      return hit
    }
  }
  if (metrics) {
    metrics.cacheMisses++
    metrics.modelCalls++
  }

  const value = validate(await compute())
  signal?.throwIfAborted()
  if (version && embeddingVersion(value) !== version)
    throw new Error('Model version changed during search')
  await cache?.put([kind, model, embeddingVersion(value), id], value, signal)
  return value
}

export async function embedAudio(analyzer, audio, model, signal, context = {}) {
  requireAudioBytes(audio)
  const id = createHash('sha256').update(audio).digest('hex')
  return cached(context, {
    kind: 'audio',
    id,
    model,
    signal,
    validate: value => validateAudio(value, model, id),
    compute: () => analyzer.embedAudio(audio, model, { signal }),
  })
}

export async function embedQuery(
  analyzer,
  { audio, text, model, signal, context },
) {
  if (audio) return embedAudio(analyzer, audio, model, signal, context)
  context.metrics.modelCalls++
  return validateEmbedding(
    await analyzer.embedText(text, model, { signal }),
    model,
  )
}

export async function soundProfile(
  analyzer,
  reference,
  model,
  signal,
  context,
) {
  const ranked = []
  for (const genre of PROFILE_GENRES) {
    signal?.throwIfAborted()
    const prompt = `This is a ${genre} music track.`
    const result = await cached(context, {
      kind: 'genre',
      id: prompt,
      model,
      signal,
      validate: value => validateEmbedding(value, model),
      compute: () => analyzer.embedText(prompt, model, { signal }),
    })
    ranked.push({ genre, score: cosine(reference.embedding, result.embedding) })
  }

  return ranked.sort((a, b) => b.score - a.score).slice(0, 3)
}
