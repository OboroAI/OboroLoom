import { makeFragment } from '../audio.mjs'
import { preparedFragment } from '../library/file-audio.mjs'
import {
  checkAnalyzer,
  embedQuery,
  embeddingVersion,
  modelVersion,
  soundProfile,
} from './analysis.mjs'

const textCapable = model => !['mert', 'mert-mixed'].includes(model)

async function prepareAudio(analyzer, audio, fragment, signal) {
  if (!fragment || audio?.[preparedFragment]) return audio
  return analyzer.makeFragment
    ? analyzer.makeFragment(audio, fragment, { signal })
    : makeFragment(audio, fragment, signal)
}

export async function prepareSession({
  analyzer,
  model,
  audio,
  fragment,
  text,
  profileEnabled,
  cache,
  metrics,
  ...options
}) {
  const models = model === 'hybrid' ? ['clap', 'mert'] : [model]
  const queries = new Map(),
    contexts = new Map()
  if (!analyzer) return { queries, contexts }
  if (!audio && models.some(name => !textCapable(name)))
    throw new TypeError('Choose a reference track for MERT or Hybrid')
  audio = await prepareAudio(analyzer, audio, fragment, options.signal)

  for (const name of models) {
    const spec = await checkAnalyzer(analyzer, { ...options, model: name })
    const version = modelVersion(spec)
    const context = {
      cache: version || options.explicitCache ? cache : undefined,
      metrics,
      version,
    }
    const query = await embedQuery(analyzer, {
      audio,
      text,
      model: name,
      signal: options.signal,
      context,
    })
    if (context.version && embeddingVersion(query) !== context.version)
      throw new Error('Model version changed during search')
    context.version = embeddingVersion(query)
    contexts.set(name, context)
    queries.set(name, query)
  }

  const [primary] = queries.values()
  const profile =
    profileEnabled && textCapable(primary.model)
      ? await soundProfile(
          analyzer,
          primary,
          primary.model,
          options.signal,
          contexts.get(primary.model),
        )
      : undefined
  if (options.instrumental && !textCapable(primary.model)) {
    const spec = await checkAnalyzer(analyzer, { ...options, model: 'clap' })
    contexts.set('clap', { cache, metrics, version: modelVersion(spec) })
  }

  return { queries, contexts, primary, profile }
}

// Map by the immutable rating snapshot. Current candidate IDs can be reused after a reimport.
export function restoreFeedback(feedback, queries) {
  return feedback.map(item => {
    if (item.embeddings === undefined) return item
    const historicalVectors = {}
    for (const [name, query] of queries) {
      const saved = item.embeddings?.[name]
      if (
        !saved ||
        saved.modelId !== query.modelId ||
        saved.revision !== query.revision ||
        saved.embeddingVersion !== query.embeddingVersion ||
        saved.vector?.length !== query.dimension
      )
        continue
      historicalVectors[name] = {
        values: saved.vector,
        version: embeddingVersion(query),
      }
    }
    return { ...item, historicalVectors }
  })
}

export function snapshotVectors(results, vectors, queries) {
  const feedback = new Map()
  for (const track of results) {
    const saved = {}
    for (const [name, query] of queries) {
      const vector = vectors.get(track.id)?.[name]
      if (vector)
        saved[name] = {
          modelId: query.modelId,
          revision: query.revision,
          embeddingVersion: query.embeddingVersion,
          vector: vector.values,
        }
    }
    if (Object.keys(saved).length) feedback.set(track.id, saved)
  }

  return feedback
}
