import { createHash } from 'node:crypto'
import { makeFragment, requireAudioBytes } from '../audio.mjs'
import { PROFILE_GENRES } from '../constants/search.mjs'
import { cosine } from '../ranking.mjs'

export function embeddingVersion(result) {
  return `${result.modelId}@${result.revision}:${result.embeddingVersion}`
}

function validateEmbedding(result, model) {
  if (result?.model !== model || !result.modelId || !result.revision || !result.embeddingVersion ||
      result.dimension !== result.embedding?.length) {
    throw new Error('Analyzer returned an incompatible embedding')
  }

  cosine(result.embedding, result.embedding)

  return result
}

export async function checkAnalyzer(analyzer, { model, legacyWorker, needsDecoder, signal }) {
  const health = await analyzer?.health?.({ signal })
  const availableModel = health?.models?.[model]
  if ((legacyWorker && (health?.version !== 3 || availableModel?.enabled !== true)) ||
      (health?.models && (!availableModel || availableModel.enabled === false || availableModel.state === 'error'))) {
    throw new Error(`Analyzer model ${model} is unavailable`)
  }

  if (health?.decoderAvailable === false && needsDecoder) {
    throw new Error('The analyzer requires FFmpeg and ffprobe for audio')
  }
}

export async function embedAudio(analyzer, audio, model, signal) {
  requireAudioBytes(audio)

  const sha256 = createHash('sha256').update(audio).digest('hex')
  const result = validateEmbedding(await analyzer.embedAudio(audio, model, { signal }), model)

  const { analysis, audioSha256 } = result
  if (audioSha256 !== sha256 || !analysis?.segments?.length ||
      !Number.isFinite(analysis.sourceDurationSeconds) ||
      !Number.isFinite(analysis.analyzedDurationSeconds) || analysis.analyzedDurationSeconds <= 0) {
    throw new Error('Analyzer did not confirm the submitted audio')
  }

  return result
}

async function embedText(analyzer, text, model, signal) {
  return validateEmbedding(await analyzer.embedText(text, model, { signal }), model)
}

export async function embedQuery(analyzer, { audio, text, fragment, model, signal }) {
  if (fragment) {
    audio = analyzer.makeFragment
      ? await analyzer.makeFragment(audio, fragment, { signal })
      : await makeFragment(audio, fragment, signal)
  }

  return audio ? embedAudio(analyzer, audio, model, signal) : embedText(analyzer, text, model, signal)
}

export async function soundProfile(analyzer, reference, model, signal) {
  const ranked = []
  for (const genre of PROFILE_GENRES) {
    signal?.throwIfAborted()
    const result = await embedText(analyzer, `This is a ${genre} music track.`, model, signal)
    if (embeddingVersion(result) !== embeddingVersion(reference)) {
      throw new Error('Model version changed during genre profiling')
    }

    ranked.push({ genre, score: cosine(reference.embedding, result.embedding) })
  }

  return ranked.sort((a, b) => b.score - a.score).slice(0, 3)
}
