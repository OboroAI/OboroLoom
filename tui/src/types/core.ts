export interface Track {
  id: string
  title: string
  artist: string
  album?: string
  genre?: string
  duration?: number
}

export type CatalogEntry = Track & { file?: string }

export type CatalogSource = "argument" | "environment" | "default"
export type CatalogState = "ready" | "missing" | "error"

export interface SearchResponse {
  results: Track[]
  model?: string
  stats: { candidateCount: number; analyzedCount: number; failedCount: number }
  warnings: string[]
  providers: { name: string; enabled: boolean }[]
}

export type Search = (input: { text: string; signal?: AbortSignal }) => Promise<SearchResponse>

export interface LocalTracks {
  search(input: { query: string; limit: number; signal: AbortSignal }): { tracks: Track[] }
}

export interface LoadedCatalog {
  catalog: CatalogState
  library: Track[]
  tracks: LocalTracks
  error?: string
}

export interface MusicCoreApi {
  createLocalTracks(entries: CatalogEntry[], options?: { root: string }): LocalTracks
  createSearch(options: { tracks: LocalTracks }): Search
}

export interface MusicCore {
  catalog: CatalogState
  path: string
  source: CatalogSource
  error?: string
  library: Track[]

  search: Search
  filter(query: string, signal: AbortSignal): Promise<Track[]>
  reload(): Promise<MusicCore>
}
