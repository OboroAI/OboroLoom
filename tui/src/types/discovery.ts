import type { discoveryToggles } from "../constants/discovery"
import type {
  audioDevices,
  modelChoices,
  searchDepths,
} from "../constants/discovery"
import type { Track } from "./core"

export type DiscoveryModel = (typeof modelChoices)[number]["id"]
export type AcousticModel = Exclude<DiscoveryModel, "metadata">
export type SearchDepth = (typeof searchDepths)[number]
export type AudioDevice = (typeof audioDevices)[number]
export type WeightTarget = AcousticModel | "translator"

export interface DiscoverySettings {
  providerFile?: string
  language?: "en" | "ru"
  hideSeen?: boolean
  hideKnown?: boolean
  hideLibrary?: boolean
  listenBrainz: boolean
  model: DiscoveryModel
  depth: SearchDepth
  python?: string
  modelCache?: string
  device?: AudioDevice
  ffmpeg?: string
  ffprobe?: string
}

export interface DiscoveryConfiguration {
  settings: DiscoverySettings
  error?: string
}

export interface ProviderStatus {
  name: string
  enabled: boolean
}

export interface CandidateRequest {
  seed?: Track
  reference?: Track
  query?: string
  explicitGenre?: string
  acoustic?: boolean
  signal?: AbortSignal
  limit: number
  analysisLimit?: number
  excludeIdentities?: Set<string>
  profile?: { genre: string; score: number }[]
}

export interface CandidateResponse {
  tracks: Track[]
  providers?: ProviderStatus[]
  warnings?: string[]
}

export interface CandidateProvider {
  search(
    input: CandidateRequest,
  ): CandidateResponse | Promise<CandidateResponse>
}

export interface LocalAnalyzer {
  health(options: { signal?: AbortSignal }): Promise<AnalyzerHealth>
  embedText(
    text: string,
    model: AcousticModel,
    options: { signal?: AbortSignal },
  ): Promise<unknown>
  embedAudio(
    audio: Buffer,
    model: AcousticModel,
    options: { signal?: AbortSignal },
  ): Promise<unknown>
  close(): Promise<void>
}

export interface AnalyzerHealth {
  decoderAvailable?: boolean
  models?: Partial<
    Record<AcousticModel, { enabled?: boolean; cached?: boolean }>
  >
}

export type DiscoveryToggle = (typeof discoveryToggles)[number]["key"]
