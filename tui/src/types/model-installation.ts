import type { WeightTarget } from "./discovery"
import type { modelInstallStages } from "../constants/model-installation"
import type { createModelHealth } from "../state/model-health"

export interface ModelEnvironment {
  python: string
  sourcePython: string
  managed?: string | null
}
export type ModelEnvironmentRegistry = Partial<
  Record<"base" | "muq", ModelEnvironment>
>
export type ModelInstalledFlags = Partial<Record<WeightTarget, boolean>>
export interface ModelStorage {
  installedBytes: number
  downloadBytes: number
}
export type ModelStorageInventory = Partial<Record<WeightTarget, ModelStorage>>
export interface ModelInstallProgress {
  stage: keyof typeof modelInstallStages
  label?: string
  completed?: number
  total?: number
  unit?: "bytes" | "files"
  remainingSeconds?: number | null
  models?: ModelInstalledFlags
  storage?: ModelStorageInventory
}
export type ModelProgressReporter = (progress: ModelInstallProgress) => void
export type ModelTaskKind = "check" | "install" | "remove"
export type ModelTaskStatus =
  | "queued"
  | "running"
  | "done"
  | "cancelled"
  | "error"
export type ModelTaskOutcome = Exclude<ModelTaskStatus, "queued" | "running">
export interface ModelTask {
  id: number
  target: WeightTarget
  kind: ModelTaskKind
  status: ModelTaskStatus
  progress: ModelInstallProgress
  automatic?: boolean
  error?: string
}
export interface ModelJobOptions {
  execute: (
    task: ModelTask,
    signal: AbortSignal,
    progress: ModelProgressReporter,
  ) => Promise<void>
  settled: (task: ModelTask, status: ModelTaskOutcome) => void
}
export interface ModelProcessOptions {
  python: string
  args: string[]
  signal: AbortSignal
  onProgress: ModelProgressReporter
}
export interface ModelDownloadRow {
  id: number
  title: string
  stage: string
  detail: string
  transfer: string
  bar: string
  color: string
  actionLabel: string
  action: () => void
  active: boolean
  dismiss?: () => void
  dismissActive: boolean
  error?: string
}
export interface ModelDownloadsOptions {
  health: ReturnType<typeof createModelHealth>
  t: (label: string) => string
  confirmRemoval: (target: WeightTarget) => void
}
