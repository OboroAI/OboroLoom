import type { QueueEntry } from "./integrations"
import type { ModelAvailability } from "./models"
import type {
  Enrichment,
  ProviderCheckOptions,
  ProviderConfigId,
  ProviderEditorId,
  ProviderFormValues,
  ProviderPatch,
  SuiteProviderStatus,
} from "./integrations"
import type {
  History,
  LibraryKind,
  Search,
  SearchProgress,
  SearchRequest,
} from "./search"
import type {
  CandidateProvider,
  CandidateRequest,
  CandidateResponse,
  DiscoveryConfiguration,
  DiscoveryModel,
  DiscoverySettings,
  LocalAnalyzer,
  ProviderStatus,
} from "./discovery"

export interface Track {
  id: string
  title: string
  artist: string
  album?: string
  genre?: string
  duration?: number
  recordingMbid?: string
  artistMbids?: string[]
  isrc?: string
  isrcs?: string[]
  provider?: string
  url?: string
  candidateSources?: string[]
  canPreview?: boolean
  hasAudio?: boolean
  count?: number
  catalogRanks?: Record<string, number>
}

export type CatalogEntry = Track & { file?: string }
export type NewTrack = Omit<CatalogEntry, "id">

export type CatalogSource = "argument" | "environment" | "settings" | "default"
export type CatalogState = "ready" | "missing" | "error"

export interface CatalogInspection {
  catalog: CatalogState
  count: number
  error?: string
}

export interface SearchResponse {
  query?: { text?: string; normalizedText?: string }
  searchId?: string
  request?: SearchRequest
  feedbackVectors?: unknown
  results: Track[]
  model?: string
  stats: { candidateCount: number; analyzedCount: number; failedCount: number }
  warnings: string[]
  providers: ProviderStatus[]
}

export interface LocalAudioFile {
  path: string
  size: number
}

export interface LocalTracks extends CandidateProvider {
  audioFile(
    id: string,
    options: { signal?: AbortSignal },
  ): Promise<LocalAudioFile | null>
  get(
    id: string,
    options?: { signal?: AbortSignal },
  ): Track | undefined | Promise<Track | undefined>
  browse(input: { query: string; kind: LibraryKind; limit: number }): Track[]
  search(input: CandidateRequest): CandidateResponse
  findRecordings(track: Track, options: { signal?: AbortSignal }): Track[]
  readAudio(
    track: Track,
    options: { signal?: AbortSignal; fragment?: SearchRequest["fragment"] },
  ): Promise<Buffer | null>
}

export interface LoadedCatalog {
  catalog: CatalogState
  library: Track[]
  tracks: LocalTracks
  hasAudio: boolean
  error?: string
}

export interface MusicCoreApi {
  createLocalTracks(
    entries: CatalogEntry[],
    options?: { root: string },
  ): LocalTracks
  combineProviders(options: {
    local: LocalTracks
    online: CandidateProvider
  }): CandidateProvider
  createSearch(options: {
    tracks: LocalTracks
    providers: CandidateProvider
    vectorIndex?: unknown
    cacheDirectory?: string
    analyzer?: LocalAnalyzer
    getCandidateAudio?: LocalTracks["readAudio"]
  }): Search
}

export interface MusicCore {
  modelAvailability: ModelAvailability
  catalog: CatalogState
  path: string
  source: CatalogSource
  error?: string
  settingsError?: string
  library: Track[]
  hasAudio: boolean
  discovery: DiscoveryConfiguration

  importSummary?: {
    added: number
    updated: number
    removed: number
    warnings: string[]
  }
  providerError?: string
  providerStatus: SuiteProviderStatus[]
  providerForm(id: ProviderEditorId): ProviderFormValues
  configureProvider(
    id: ProviderConfigId,
    patch: ProviderPatch,
  ): Promise<MusicCore>
  hasExternalDiscovery: boolean
  sonicPath(
    from: string,
    to: string,
    steps: number,
    model: DiscoveryModel,
    signal: AbortSignal,
  ): Promise<string[]>
  history: History
  import(source: string, signal?: AbortSignal): Promise<MusicCore>
  index(
    signal: AbortSignal,
    onProgress?: (event: SearchProgress) => void,
    model?: DiscoveryModel,
  ): Promise<unknown>
  checkProvider(
    id: string,
    signal: AbortSignal,
    options?: ProviderCheckOptions,
  ): Promise<string>
  inspectCatalog(signal: AbortSignal): Promise<CatalogInspection>
  play(track: Track, signal: AbortSignal): Promise<string>
  enrich(track: Track, signal: AbortSignal): Promise<Enrichment>
  queue(
    reference: string,
    queued?: string[],
    limit?: number,
    signal?: AbortSignal,
  ): Promise<QueueEntry[]>
  search: Search
  filter(
    query: string,
    signal: AbortSignal,
    kind?: LibraryKind,
  ): Promise<Track[]>
  reload(): Promise<MusicCore>
  addTrack(track: NewTrack): Promise<MusicCore>
  configure(settings: Partial<DiscoverySettings>): Promise<MusicCore>
  close(): Promise<void>
}
