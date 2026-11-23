import type { SearchResponse, Track } from "./core"
import type { DiscoveryModel, SearchDepth } from "./discovery"
import type {
  diversities,
  tempos,
  vocalModes,
  libraryKinds,
} from "../constants/search"

export type Diversity = (typeof diversities)[number]
export type Tempo = (typeof tempos)[number]
export type Vocals = (typeof vocalModes)[number]
export type LibraryKind = (typeof libraryKinds)[number]
export type Rating = "like" | "dislike" | "known"

export interface SearchProgress {
  stage?: string
  message?: string
  completed?: number
  total?: number
}

export interface Preferences {
  genre?: string
  mood?: string
  tempo?: Tempo
  instrument?: string
  vocals?: Vocals
}

export interface SearchRequest {
  text?: string
  referenceId?: string
  fragment?: { startSeconds: number; endSeconds: number }
  preferences?: Preferences
  diversity?: Diversity
  depth?: SearchDepth
  model?: DiscoveryModel
  hideSeen?: boolean
  hideKnown?: boolean
  hideLibrary?: boolean
  excludeIdentities?: string[]
}

export interface SearchOptions extends SearchRequest {
  feedback?: unknown[]
  signal?: AbortSignal
  onProgress?: (progress: SearchProgress) => void
}

export type Search = (input: SearchOptions) => Promise<SearchResponse>

export interface SearchFields {
  track?: string
  start?: string
  end?: string
  model?: string
  depth?: string
  diversity?: string
  genre?: string
  mood?: string
  tempo?: string
  instrument?: string
  vocals?: string
}

export interface HistoryEntry {
  id: string
  request: SearchRequest
  results: Track[]
  createdAt: number
}

export interface RatedEntry {
  searchId: string
  trackId: string
  track: Track
  request: SearchRequest
  rating: Rating
}

export interface History {
  recordSearch(input: {
    id: string
    request: SearchRequest
    results: Track[]
    feedbackVectors?: unknown
  }): Promise<unknown>
  list(): Promise<HistoryEntry[]>
  likes(): Promise<RatedEntry[]>
  rate(input: {
    searchId: string
    trackId: string
    rating: Rating
  }): Promise<unknown>
  removeRating(input: { searchId: string; trackId: string }): Promise<unknown>
  exclusions(input: {
    hideSeen?: boolean
    hideKnown?: boolean
  }): Promise<string[]>
  feedback(model: string): Promise<unknown[]>
}
