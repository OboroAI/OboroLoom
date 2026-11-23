import { createHash } from "node:crypto"
import { join } from "node:path"
import * as coreApi from "../../src/index.mjs"
import { createHistory } from "../../src/history.mjs"
import {
  buildVectorIndex,
  createVectorIndex,
} from "../../src/library/vector-index.mjs"
import { browseCollection } from "../../src/library/collection-browse.mjs"
import { createProviderSuite } from "../../src/providers/configuration.mjs"
import { findLocalSonicPath } from "../../src/providers/sonic-path.mjs"
import { smartQueue } from "../../src/smart-queue.mjs"
import { openLocalAnalyzer } from "./audio-setup"
import { audioRuntime } from "./audio-runtime"
import { loadModelAvailability } from "./model-availability"
import { observeModelAvailability } from "./model-analyzer"
import { externalDiscoverySources } from "./constants/discovery"
import { configDirectory } from "./catalog-files"
import { audition } from "./playback"
import { loadTuiProviderConfig, providerFormValues } from "./provider-settings"
import { createSearchRunner } from "./search-runner"
import type { LocalTracks, MusicCoreApi, Track } from "./types/core"
import type {
  AcousticModel,
  DiscoverySettings,
  DiscoveryModel,
} from "./types/discovery"
import type {
  CreateSuite,
  OpenHistory,
  ProviderCheckOptions,
  ProviderConfig,
  ProviderEditorId,
  QueueFunction,
  SonicPath,
} from "./types/integrations"
import type { LibraryKind, Search, SearchProgress } from "./types/search"
import type { ModelAvailability } from "./types/models"

const { combineProviders, createSearch } = coreApi as unknown as MusicCoreApi

export async function createDiscovery(
  tracks: LocalTracks,
  hasAudio: boolean,
  settings: DiscoverySettings,
  path: string,
  previousAvailability?: ModelAvailability,
) {
  const modelAvailability = await loadModelAvailability(
    settings,
    previousAvailability,
  )
  let config: ProviderConfig = {}
  let raw: ProviderConfig = {}
  let providerError: string | undefined
  const buildSuite = (current: ProviderConfig) =>
    (createProviderSuite as unknown as CreateSuite)(
      { ...current, listenbrainz: settings.listenBrainz },
      {
        readReferenceAudio: (seed, options) => tracks.readAudio(seed, options),
      },
    )
  let suite: ReturnType<CreateSuite>

  try {
    const loaded = await loadTuiProviderConfig(settings)
    suite = buildSuite(loaded.config)
    config = loaded.config
    raw = loaded.raw
  } catch (cause) {
    providerError = cause instanceof Error ? cause.message : String(cause)
    suite = buildSuite(config)
  }

  const remote = config.navidrome?.enabled ? suite.navidrome : undefined
  const owner = createHash("sha256").update(path).digest("hex")
  const directory = join(configDirectory(), "index", owner)
  const cacheDirectory = join(configDirectory(), "embeddings")
  const history = (createHistory as unknown as OpenHistory)({
    directory: join(configDirectory(), "history"),
    owner,
  })

  const analyzers = new Map<
    AcousticModel,
    ReturnType<typeof openLocalAnalyzer>
  >()
  const analyzerPython = new Map<AcousticModel, string>()

  function analyzerFor(model: AcousticModel) {
    const existing = analyzers.get(model)
    const python = audioRuntime({ ...settings, model }).python
    if (existing && analyzerPython.get(model) === python) return existing
    if (existing) void existing.close()
    const analyzer = observeModelAvailability(
      openLocalAnalyzer({ ...settings, model }),
      model,
      modelAvailability,
    )
    analyzers.set(model, analyzer)
    analyzerPython.set(model, python)
    return analyzer
  }

  const references = {
    ...tracks,
    get: (
      id: string,
      options: NonNullable<Parameters<LocalTracks["get"]>[1]>,
    ) =>
      remote && id.startsWith("navidrome:")
        ? remote.get(id, options)
        : tracks.get(id, options),
    readAudio: (
      track: Track,
      options: Parameters<LocalTracks["readAudio"]>[1],
    ) =>
      remote && track.id.startsWith("navidrome:")
        ? remote.readAudio(track, { signal: options.signal })
        : tracks.readAudio(track, options),
  }

  const providers = combineProviders({ local: tracks, online: suite.online })
  const canAnalyze =
    hasAudio || Boolean(remote) || Boolean(config.openAudio?.enabled)

  const play = async (track: Track, signal: AbortSignal) => {
    const source =
      (await tracks.audioFile(track.id, { signal })) ??
      (await suite.readPlaybackAudio(track, { signal }))
    return audition(track, source, signal)
  }

  const engines = new Map<string, Search>()
  function engine(model?: AcousticModel) {
    const name = model ?? "metadata"
    const key = `${name}:${model ? audioRuntime({ ...settings, model }).python : ""}`
    const cached = engines.get(key)
    if (cached) return cached
    const search = createSearch({
      tracks: references,
      providers,
      analyzer: model ? analyzerFor(model) : undefined,
      vectorIndex: createVectorIndex(directory),
      cacheDirectory,
      getCandidateAudio: async (track, options) => {
        if (track.candidateSources?.includes("local")) {
          const bytes = await tracks.readAudio(track, options)
          if (bytes) return bytes
        }
        return suite.getCandidateAudio(track, options)
      },
    })
    engines.set(key, search)
    return search
  }

  const status = suite.status()
  const hasExternalDiscovery = status.some(
    (source) =>
      source.enabled &&
      source.configured &&
      externalDiscoverySources.has(source.id),
  )
  const search = createSearchRunner(
    settings,
    tracks,
    history,
    canAnalyze,
    hasExternalDiscovery,
    providerError,
    engine,
  )

  async function index(
    signal: AbortSignal,
    onProgress?: (event: SearchProgress) => void,
    model: DiscoveryModel = settings.model,
  ) {
    if (model === "metadata" || model === "hybrid")
      throw new Error("Select an individual audio model to build its index.")
    return buildVectorIndex({
      tracks,
      analyzer: analyzerFor(model),
      model,
      directory,
      cacheDirectory,
      signal,
      onProgress,
    })
  }

  async function filter(
    query: string,
    signal: AbortSignal,
    kind: LibraryKind = "track",
  ): Promise<Track[]> {
    return browseCollection(tracks, remote, {
      query,
      kind,
      limit: Number.MAX_SAFE_INTEGER,
      signal,
    })
  }

  async function queue(
    id: string,
    queued: string[] = [],
    limit = 24,
    signal = new AbortController().signal,
  ) {
    const reference = await references.get(id, { signal })
    if (!reference) throw new Error("Unknown reference for smart queue.")
    const response = await search({ referenceId: id, signal })
    const tracks = await filter("", signal)
    return (smartQueue as unknown as QueueFunction)({
      tracks,
      reference,
      similar: response.results,
      queued,
      history: await history.likes(),
      excluded: await history.exclusions({ hideKnown: settings.hideKnown }),
      limit,
    })
  }

  async function sonicPath(
    fromId: string,
    toId: string,
    steps: number,
    model: DiscoveryModel,
    signal: AbortSignal,
  ) {
    if (remote && fromId.startsWith("navidrome:"))
      return remote.findSonicPath({ fromId, toId, steps, signal })
    const index = createVectorIndex(directory)
    const options = { signal }
    const entries = await index.entries(tracks, model, options)
    return (findLocalSonicPath as SonicPath)(entries, {
      fromId,
      toId,
      steps,
      signal,
    })
  }

  return {
    modelAvailability,
    providerError,
    providerStatus: status,
    hasExternalDiscovery,
    sonicPath,
    search,
    index,
    history,
    filter,
    queue,
    play,
    providerForm: (id: ProviderEditorId) => providerFormValues(raw, id),
    checkProvider: (
      id: string,
      signal: AbortSignal,
      options?: ProviderCheckOptions,
    ) => suite.check(id, { ...options, signal }),
    enrich: (track: Track, signal: AbortSignal) =>
      suite.enrich(track, { signal }),
    close: async () => {
      const active = [...analyzers.values()]
      analyzers.clear()
      analyzerPython.clear()
      engines.clear()
      await Promise.all(active.map((analyzer) => analyzer.close()))
    },
  }
}
