import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { createSearch } from '../../src/search.mjs'
import { createLocalAnalyzer } from '../../src/local-analyzer.mjs'
import { createHistory, trackSnapshot } from '../../src/history.mjs'
import { ownerDirectory } from '../../src/history/database.mjs'
import { loadProviderConfig } from '../../src/providers/configuration.mjs'
import { combineProviders } from '../../src/providers/combine.mjs'
import {
  createVectorIndex,
  buildVectorIndex,
} from '../../src/library/vector-index.mjs'
import { composeDescription } from '../../src/search/description.mjs'
import { openCollection } from './collection.mjs'
import { fail } from './http.mjs'

export async function createContext({
  owner,
  catalog,
  providerFile,
  stateDirectory,
  audio = true,
  providerConfig,
  analyzerOptions = {},
}) {
  const directory = ownerDirectory(stateDirectory, owner)
  const history = createHistory({
    directory: join(stateDirectory, 'history'),
    owner,
  })

  const config =
    providerConfig ??
    (providerFile
      ? await loadProviderConfig(providerFile)
      : { listenbrainz: true })
  const { tracks, suite, local, remote } = await openCollection(
    catalog && resolve(catalog),
    config,
  )
  const analyzer = audio ? createLocalAnalyzer(analyzerOptions) : undefined
  const scope = createHash('sha256')
    .update(catalog ? resolve(catalog) : owner)
    .digest('hex')
  const vectorIndex = createVectorIndex(join(directory, 'index', scope))
  const findShown = async id => {
    const records = await history.list()
    for (const record of records) {
      const hit = record.results.find(t => t.id === id)
      if (hit) return hit
    }
    return (await history.likes()).find(row => row.trackId === id)?.track
  }

  return {
    tracks,
    suite,
    history,
    analyzer,
    findShown,
    config,
    async index(model, { signal, onProgress }) {
      if (!analyzer) throw fail(400, 'Audio analysis is disabled')
      if (!['clap', 'music-clap', 'mert', 'mert-mixed', 'muq'].includes(model))
        throw fail(400, 'Choose an individual audio model')
      return buildVectorIndex({
        tracks: local,
        analyzer,
        model,
        signal,
        onProgress,
        directory: join(directory, 'index', scope),
        cacheDirectory: join(directory, 'embeddings'),
      })
    },
    async search(request, { id, signal, onProgress }) {
      const {
        text,
        model,
        referenceId,
        fragment,
        preferences,
        diversity,
        depth,
        hideSeen,
        hideKnown,
        online,
        hideLibrary,
        catalogQuery,
      } = request
      validateMode(model, analyzer, fragment, preferences)
      const input = {
        text,
        model,
        referenceId,
        fragment,
        preferences,
        diversity,
        depth,
        hideSeen,
        hideKnown,
        online,
        hideLibrary: Boolean(online && hideLibrary),
        catalogQuery,
      }
      const network = online ? suite.online : remote
      const providers = network
        ? combineProviders({ local, online: network })
        : local
      const excluded = await history.exclusions({ hideSeen, hideKnown })
      const search = createSearch({
        tracks,
        providers,
        analyzer: model ? analyzer : undefined,
        vectorIndex,
        cacheDirectory: join(directory, 'embeddings'),
        getCandidateAudio: async (t, opts) =>
          (await tracks.readAudio(t, opts)) ?? suite.getCandidateAudio(t, opts),
      })
      const result = await search({
        ...input,
        text: referenceId ? undefined : composeDescription(text, preferences),
        signal,
        onProgress,
        feedback: await history.feedback(model),
        excludeIdentities: excluded,
      })
      const { feedbackVectors, ...publicResult } = result
      signal.throwIfAborted()
      await history.recordSearch({
        id,
        request: input,
        results: result.results,
        feedbackVectors,
      })
      return { ...publicResult, results: result.results.map(trackSnapshot) }
    },
    close: () => analyzer?.close(),
  }
}

function validateMode(model, analyzer, fragment, preferences) {
  if (model && !analyzer)
    throw fail(400, 'Audio analysis is disabled on this server')
  if (!model && (fragment || preferences?.vocals === 'instrumental'))
    throw fail(400, 'Select an audio model for this filter or fragment')
}
