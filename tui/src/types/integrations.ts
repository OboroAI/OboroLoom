import type { Track, LocalTracks } from "./core"
import type { History, LibraryKind, RatedEntry } from "./search"
import type { CandidateProvider } from "./discovery"

export interface ProviderConfig {
  navidrome?: {enabled?: boolean}
  listenbrainz?: boolean
  openAudio?: { enabled?: boolean }
  [provider: string]: unknown
}

export interface ProviderSuite {
  online: CandidateProvider
  navidrome?: {
    get(id: string, options: {signal?: AbortSignal}): Promise<Track | undefined>
    readAudio(track: Track, options: {signal?: AbortSignal}): Promise<Buffer | null>
    browse(options: {query: string; kind: LibraryKind; limit: number; signal: AbortSignal}): Promise<Track[]>
    findSonicPath(input: {fromId: string; toId: string; steps: number; signal: AbortSignal}): Promise<string[]>
  }
  status(): {id: string; enabled: boolean; configured: boolean; role?: string; name: string}[]
  getCandidateAudio(track: Track, options: {signal?: AbortSignal}): Promise<Buffer | null>
  readPlaybackAudio(track: Track, options: {signal?: AbortSignal}): Promise<Buffer | null>
  enrich(track: Track, options: {signal?: AbortSignal}): Promise<Enrichment>
  check(id: string, options: {signal?: AbortSignal}): Promise<string>
}

export type CreateSuite = (config: ProviderConfig, options: {readReferenceAudio: LocalTracks["readAudio"]}) => ProviderSuite
export type OpenHistory = (options: {directory: string; owner: string}) => History
export type QueueFunction = (input: {
  tracks: Track[]; reference: Track; queued: string[]; excluded: string[]; history: RatedEntry[]; similar: Track[]; limit: number
}) => {track: Track; source: string; reason: string}[]

export type SonicPath = (rows: unknown[], options: {fromId: string; toId: string; steps: number; signal: AbortSignal}) => string[]

export interface Enrichment {
  links: {provider: string; url: string; attribution?: string}[]
  artists: {name: string; provider: string}[]
  releases: {title: string; date?: string; provider: string}[]
  topTracks: Track[]
  similarArtists: {name: string; provider: string}[]
  warnings: string[]
}
