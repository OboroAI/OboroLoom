import { isAudioBytes, validateFragment } from './audio.mjs'
import { CANONICAL_CANDIDATES } from './constants/catalog.mjs'
import { SEARCH_DEPTHS, WORKER_MODELS } from './constants/search.mjs'
import { rankRecordings } from './ranking.mjs'
import { checkAnalyzer, embedQuery, soundProfile } from './search/analysis.mjs'
import { collectCandidates } from './search/candidates.mjs'

function validateInput({ text, audio, reference, fragment, catalogQuery, analyzer }) {
  const hasText = text !== undefined
  const hasAudio = audio !== undefined

  if (hasAudio && !analyzer) throw new TypeError('Reference audio requires an analyzer')

  const invalidText = hasText && (typeof text !== 'string' || !text.trim() || Array.from(text).length > 1000)
  const invalidAudio = hasAudio && (hasText || !isAudioBytes(audio))
  const missingQuery = !hasText && !hasAudio && (analyzer || (!reference && !catalogQuery))
  if (invalidText || invalidAudio || (fragment && !hasAudio) || missingQuery) {
    throw new TypeError('Supply a text description, reference audio with an optional fragment, or a local track ID')
  }

  if (fragment) validateFragment(fragment, reference?.duration)
}

async function loadReference(tracks, referenceId, reference, signal) {
  if (typeof referenceId !== 'string' || !referenceId || reference || typeof tracks?.get !== 'function') {
    throw new TypeError('Use referenceId with a local track source')
  }

  const track = await tracks.get(referenceId, { signal })
  if (!track) throw new Error(`Unknown local reference track: ${referenceId}`)

  return track
}

export function createSearch({
  worker, analyzer = worker, tracks, providers = tracks,
  getCandidateAudio = tracks && providers === tracks ? tracks.readAudio?.bind(tracks) : undefined,
  rank = rankRecordings, profileEnabled = true,
} = {}) {
  if (typeof providers?.search !== 'function' || typeof rank !== 'function') {
    throw new TypeError('Search requires a candidate provider and a ranking function')
  }

  if (analyzer && (typeof analyzer.embedText !== 'function' || typeof analyzer.embedAudio !== 'function')) {
    throw new TypeError('The analyzer must implement embedText and embedAudio')
  }

  const legacyWorker = analyzer != null && analyzer === worker

  return async function search({
    text, audio, reference, referenceId, fragment, catalogQuery = '', model = 'clap', depth = 'balanced',
    preferences = {}, diversity = 'balanced', excludeIdentities = [], signal,
  } = {}) {
    signal?.throwIfAborted()

    if (typeof model !== 'string' || !model.trim() || (legacyWorker && !WORKER_MODELS.includes(model)) ||
        !Object.hasOwn(SEARCH_DEPTHS, depth)) {
      throw new TypeError('Unknown model or search depth')
    }

    if (referenceId !== undefined) {
      reference = await loadReference(tracks, referenceId, reference, signal)

      if (analyzer && text === undefined && audio === undefined) {
        audio = await tracks.readAudio?.(reference, { signal })
        if (audio == null) throw new Error('The local reference track has no audio')
      }
    }

    validateInput({ text, audio, reference, fragment, catalogQuery, analyzer })
    const budget = SEARCH_DEPTHS[depth]

    await checkAnalyzer(analyzer, { model, legacyWorker, needsDecoder: audio !== undefined || getCandidateAudio, signal })

    const query = analyzer && await embedQuery(analyzer, { audio, text, fragment, model, signal })

    const explicitGenre = catalogQuery || preferences.genre || ''
    const profile = query && profileEnabled && !explicitGenre
      ? await soundProfile(analyzer, query, model, signal)
      : undefined

    const exclusions = new Set(excludeIdentities)

    signal?.throwIfAborted()
    const found = await providers.search({
      seed: fragment ? undefined : reference,
      reference,
      query: explicitGenre || query?.normalizedText || (!legacyWorker ? text : '') || reference?.genre || '',
      explicitGenre,
      profile,
      acoustic: Boolean(query && getCandidateAudio),
      limit: budget.candidates,
      analysisLimit: budget.analyze,
      excludeIdentities: exclusions,
      signal,
    })

    const warnings = [...(found.warnings || [])]
    const { candidates, vectors, stats } = await collectCandidates(found.tracks, {
      canonical: found[CANONICAL_CANDIDATES],
      budget, reference, excludeIdentities: exclusions, preferences, query, analyzer, getCandidateAudio, model, signal,
    })
    signal?.throwIfAborted()
    if (stats.failedCount) warnings.push(`Audio analysis failed for ${stats.failedCount} candidate(s).`)

    const results = await rank(candidates, { model, preferences, diversity, limit: budget.results, vectors, signal })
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
