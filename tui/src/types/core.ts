import type {
  AcousticModel, CandidateProvider, CandidateRequest, CandidateResponse, DiscoveryConfiguration,
  DiscoverySettings, LocalAnalyzer, ProviderStatus, SearchDepth,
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
  catalogRanks?: Record<string, number>
}

export type CatalogEntry = Track & { file?: string }
export type NewTrack = Omit<CatalogEntry, "id">

export type CatalogSource = "argument" | "environment" | "settings" | "default"
export type CatalogState = "ready" | "missing" | "error"

export interface SearchResponse {
  results: Track[]
  model?: string
  stats: { candidateCount: number; analyzedCount: number; failedCount: number }
  warnings: string[]
  providers: ProviderStatus[]
}

export type Search = (input: { text: string; signal?: AbortSignal; model?: AcousticModel; depth?: SearchDepth }) => Promise<SearchResponse>

export interface LocalTracks extends CandidateProvider {
  search(input: CandidateRequest): CandidateResponse
  findRecordings(track: Track, options: { signal?: AbortSignal }): Track[]
  readAudio(track: Track, options: { signal?: AbortSignal }): Promise<Buffer | null>
}

export interface LoadedCatalog {
  catalog: CatalogState
  library: Track[]
  tracks: LocalTracks
  hasAudio: boolean
  error?: string
}

export interface MusicCoreApi {
  createLocalTracks(entries: CatalogEntry[], options?: { root: string }): LocalTracks
  combineProviders(options: { local: LocalTracks; online: CandidateProvider }): CandidateProvider
  createSearch(options: {
    tracks: LocalTracks
    providers: CandidateProvider
    analyzer?: LocalAnalyzer
    getCandidateAudio?: LocalTracks["readAudio"]
  }): Search
}

export interface MusicCore {
  catalog: CatalogState
  path: string
  source: CatalogSource
  error?: string
  settingsError?: string
  library: Track[]
  hasAudio: boolean
  discovery: DiscoveryConfiguration

  search: Search
  filter(query: string, signal: AbortSignal): Promise<Track[]>
  reload(): Promise<MusicCore>
  addTrack(track: NewTrack): Promise<MusicCore>
  configure(settings: Partial<DiscoverySettings>): Promise<MusicCore>
  close(): Promise<void>
}
