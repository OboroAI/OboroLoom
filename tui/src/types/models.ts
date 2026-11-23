import type { Accessor } from "solid-js"
import type { createDiscoverySetup } from "../state/discovery-setup"
import type { modelCards } from "../constants/models"
import type {
  ModelInstalledFlags,
  ModelProgressReporter,
  ModelTask,
} from "./model-installation"
import type {
  AcousticModel,
  DiscoverySettings,
  WeightTarget,
} from "./discovery"

export type ModelCardDefinition = (typeof modelCards)[number]

export interface ModelsStateOptions {
  setup: ReturnType<typeof createDiscoverySetup>
  availability: Accessor<ModelAvailability>
  active: Accessor<boolean>
  t: (label: string) => string
  releaseModels: () => Promise<void>
  beforeRemoval: () => void
}

export interface ModelStorageOptions {
  settings: Accessor<DiscoverySettings>
  availability: Accessor<ModelAvailability>
  tasks: Accessor<ModelTask[]>
}

export type ModelPhase =
  | "checking"
  | "queued"
  | "downloading"
  | "removing"
  | "available"
  | "error"
  | "cancelled"
export type ModelResults = Partial<Record<WeightTarget, ModelPhase>>
export interface ModelHealthOptions {
  settings: Accessor<DiscoverySettings>
  availability: Accessor<ModelAvailability>
  verify: (
    settings: DiscoverySettings,
    model: AcousticModel,
    signal: AbortSignal,
  ) => Promise<string>
  download: (
    settings: DiscoverySettings,
    target: WeightTarget,
    signal: AbortSignal,
    progress: ModelProgressReporter,
  ) => Promise<string>
  remove: (
    settings: DiscoverySettings,
    target: WeightTarget,
    signal: AbortSignal,
    progress: ModelProgressReporter,
  ) => Promise<ModelInstalledFlags>
}

export interface ModelTaskExecutionOptions extends ModelHealthOptions {
  report: (target: WeightTarget, phase: ModelPhase) => void
}

export interface ModelAvailabilityRecord {
  available: boolean
  downloaded: boolean
}

export type ModelAvailabilityRecords = Partial<
  Record<AcousticModel, ModelAvailabilityRecord>
>

export interface ModelAvailability {
  key: string
  get(model: AcousticModel): ModelAvailabilityRecord | undefined
  update(
    model: AcousticModel,
    patch: Partial<ModelAvailabilityRecord>,
  ): Promise<void>
  subscribe(listener: (model: AcousticModel) => void): () => void
}
