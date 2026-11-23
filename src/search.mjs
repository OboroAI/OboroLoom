import { observeSearch } from './search/progress.mjs'
import { CANONICAL_CANDIDATES } from './constants/catalog.mjs'
import { SEARCH_DEPTHS, WORKER_MODELS } from './constants/search.mjs'
import { resolveInput, retrieveCandidates } from './search/input.mjs'
import { rankRecordings } from './ranking.mjs'
import {
  prepareSession,
  restoreFeedback,
  snapshotVectors,
} from './search/session.mjs'
import { createEmbeddingCache } from './search/embedding-cache.mjs'
import { collectCandidates } from './search/candidates.mjs'

function searchBudget(model, depth, legacyWorker) {
  if (
    typeof model !== 'string' ||
    !model.trim() ||
    (legacyWorker && !WORKER_MODELS.includes(model)) ||
    !Object.hasOwn(SEARCH_DEPTHS, depth)
  )
    throw new TypeError('Unknown model or search depth')
  return SEARCH_DEPTHS[depth]
}

function searchWarnings(found, index) {
  const warnings = [...(found.warnings || [])]
  if (index?.indexed > 0 && index.indexed < index.total) {
    warnings.push(
      `Local acoustic index covers ${index.indexed} of ${index.total} files; remaining tracks use metadata retrieval.`,
    )
  }

  return warnings
}

export function createSearch({
  worker,
  analyzer = worker,
  tracks,
  providers = tracks,
  getCandidateAudio = tracks && providers === tracks
    ? tracks.readAudio?.bind(tracks)
    : undefined,
  rank = rankRecordings,
  profileEnabled = true,
  cacheDirectory,
  vectorIndex,
} = {}) {
  if (typeof providers?.search !== 'function' || typeof rank !== 'function') {
    throw new TypeError(
      'Search requires a candidate provider and a ranking function',
    )
  }

  if (
    analyzer &&
    (typeof analyzer.embedText !== 'function' ||
      typeof analyzer.embedAudio !== 'function')
  ) {
    throw new TypeError('The analyzer must implement embedText and embedAudio')
  }

  const legacyWorker = analyzer != null && analyzer === worker

  const cache = createEmbeddingCache({ directory: cacheDirectory })

  return async function search({
    text,
    audio: suppliedAudio,
    reference: suppliedReference,
    referenceId,
    fragment,
    catalogQuery = '',
    model = 'clap',
    depth = 'balanced',
    preferences = {},
    diversity = 'balanced',
    excludeIdentities = [],
    hideLibrary = false,
    feedback = [],
    onProgress,
    signal,
  } = {}) {
    const { progress, timing } = observeSearch(onProgress, signal)
    const metrics = { cacheHits: 0, cacheMisses: 0, modelCalls: 0 }
    progress('preparing', 'Preparing search')

    const budget = searchBudget(model, depth, legacyWorker)
    const { audio, reference } = await resolveInput(
      {
        audio: suppliedAudio,
        reference: suppliedReference,
        referenceId,
        fragment,
        text,
        catalogQuery,
        signal,
      },
      tracks,
      analyzer,
    )

    const session = await prepareSession({
      analyzer,
      model,
      audio,
      text,
      fragment,
      signal,
      profileEnabled,
      cache,
      explicitCache: cacheDirectory !== undefined,
      legacyWorker,
      needsDecoder: Boolean(audio || getCandidateAudio),
      metrics,
      instrumental: preferences.vocals === 'instrumental',
    })
    const { primary: query, profile } = session
    progress('candidates', 'Finding recommendations')
    const exclusions = new Set(excludeIdentities)
    const { found, index } = await retrieveCandidates({
      providers,
      vectorIndex,
      tracks,
      reference,
      fragment,
      session,
      excludeIdentities: exclusions,
      catalogQuery,
      preferences,
      text,
      legacyWorker,
      getCandidateAudio,
      hideLibrary,
      budget,
      signal,
    })
    const warnings = searchWarnings(found, index)
    if (
      preferences.vocals === 'instrumental' &&
      !(query && getCandidateAudio)
    ) {
      warnings.push(
        'Instrumental filtering requires acoustic analysis; showing catalog results.',
      )
      preferences = { ...preferences, vocals: '' }
    }
    const { candidates, vectors, stats } = await collectCandidates(
      found.tracks,
      {
        canonical: found[CANONICAL_CANDIDATES],
        budget,
        reference,
        excludeIdentities: exclusions,
        preferences,
        session,
        analyzer,
        getCandidateAudio,
        progress,
        signal,
      },
    )
    signal?.throwIfAborted()
    if (stats.failedCount)
      warnings.push(
        `Audio analysis failed for ${stats.failedCount} candidate(s).`,
      )

    if (stats.unknownVocals)
      warnings.push(
        `Vocal classification unavailable for ${stats.unknownVocals} candidate(s).`,
      )
    progress('ranking', 'Ranking recordings')
    const historicalFeedback = restoreFeedback(feedback, session.queries)
    const results = await rank(candidates, {
      model,
      preferences,
      diversity,
      limit: budget.results,
      vectors,
      feedback: historicalFeedback,
      signal,
    })
    progress('ranking', 'Search complete', 1, 1)
    signal?.throwIfAborted()

    const response = {
      results,
      normalizedText: query?.normalizedText,
      query: { text, normalizedText: query?.normalizedText },
      model: query ? model : undefined,
      profile,
      stats: {
        ...stats,
        ...metrics,
        ...timing(),
        ...(index && {
          indexCoverage: { indexed: index.indexed, total: index.total },
        }),
      },
      warnings: [...new Set(warnings)].slice(0, 20),
      providers: found.providers || [],
    }
    Object.defineProperty(response, 'feedbackVectors', {
      value: snapshotVectors(results, vectors, session.queries),
    })
    return response
  }
}
