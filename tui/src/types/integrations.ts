import type { Track, LocalTracks } from "./core"
import type { History, LibraryKind, RatedEntry } from "./search"
import type { CandidateProvider } from "./discovery"
import type { providerCards, providerForms } from "../constants/providers"

export type ProviderCardId = (typeof providerCards)[number]["id"]
export type ProviderEditorId = keyof typeof providerForms
export type ProviderConfigId = ProviderEditorId | "deezer"
export type ProviderEditField =
  (typeof providerForms)[ProviderEditorId][number]["key"]
export type ProviderEditValues = Partial<Record<ProviderEditField, string>>
export type ProviderPatch = Partial<
  Record<ProviderEditField, string | undefined>
> & { enabled?: boolean }

export interface ProviderFormField {
  key: ProviderEditField
  label: string
  example: string
  secret?: boolean
  optional?: boolean
}

export interface ProviderFormValues {
  values: ProviderEditValues
  savedSecrets: ProviderEditField[]
  saved: boolean
}

export interface ProviderCheckOptions {
  allowDisabled?: boolean
}

export type ProviderHealthPhase =
  | "unchecked"
  | "checking"
  | "available"
  | "empty"
  | "missing"
  | "error"
  | "cancelled"

export interface ProviderHealth {
  phase: ProviderHealthPhase
  message?: string
  checkedAt?: number
  count?: number
}

export interface SuiteProviderStatus {
  id: Exclude<ProviderCardId, "local">
  enabled: boolean
  configured: boolean
  role?: string
  name: string
}

export interface ProviderConfig {
  navidrome?: { enabled?: boolean }
  listenbrainz?: boolean
  openAudio?: { enabled?: boolean }
  [provider: string]: unknown
}

export interface ProviderSuite {
  online: CandidateProvider
  navidrome?: {
    get(
      id: string,
      options: { signal?: AbortSignal },
    ): Promise<Track | undefined>
    readAudio(
      track: Track,
      options: { signal?: AbortSignal },
    ): Promise<Buffer | null>
    browse(options: {
      query: string
      kind: LibraryKind
      limit: number
      signal: AbortSignal
    }): Promise<Track[]>
    findSonicPath(input: {
      fromId: string
      toId: string
      steps: number
      signal: AbortSignal
    }): Promise<string[]>
  }
  status(): SuiteProviderStatus[]
  getCandidateAudio(
    track: Track,
    options: { signal?: AbortSignal },
  ): Promise<Buffer | null>
  readPlaybackAudio(
    track: Track,
    options: { signal?: AbortSignal },
  ): Promise<Buffer | null>
  enrich(track: Track, options: { signal?: AbortSignal }): Promise<Enrichment>
  check(
    id: string,
    options: ProviderCheckOptions & { signal?: AbortSignal },
  ): Promise<string>
}

export type CreateSuite = (
  config: ProviderConfig,
  options: { readReferenceAudio: LocalTracks["readAudio"] },
) => ProviderSuite
export type OpenHistory = (options: {
  directory: string
  owner: string
}) => History
export type QueueFunction = (input: {
  tracks: Track[]
  reference: Track
  queued: string[]
  excluded: string[]
  history: RatedEntry[]
  similar: Track[]
  limit: number
}) => QueueEntry[]

export type SonicPath = (
  rows: unknown[],
  options: { fromId: string; toId: string; steps: number; signal: AbortSignal },
) => string[]

export interface Enrichment {
  links: { provider: string; url: string; attribution?: string }[]
  artists: { name: string; provider: string }[]
  releases: { title: string; date?: string; provider: string }[]
  topTracks: Track[]
  similarArtists: { name: string; provider: string }[]
  warnings: string[]
}

export interface QueueEntry {
  track: Track
  source: string
  reason: string
}
