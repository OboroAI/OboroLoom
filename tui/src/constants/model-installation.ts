import { fileURLToPath } from "node:url"

export const modelManagerScript = fileURLToPath(
  new URL("../../../worker/manage_models.py", import.meta.url),
)
export const modelRuntimeDirectory = "runtimes"
export const environmentRegistryFile = "environments.json"
export const downloadProgressInterval = 160
export const progressBarSymbols = { filled: "█", empty: "░" } as const
export const modelActionSymbols = {
  install: "↓",
  remove: "\u{F09E7}", // Nerd Fonts: delete outline that fits one terminal cell.
  cancel: "×",
  queued: "◷",
  idle: "◉",
  empty: "○",
} as const
export const modelInstallStages = {
  inventory: "Model storage",
  queued: "Queued",
  environment: "Environment",
  dependencies: "Downloading packages",
  configuring: "Configuring",
  resolving: "Preparing download",
  weights: "Downloading model",
  checking: "Checking model…",
  removing: "Removing",
  installed: "Checking model…",
  removed: "Removed",
  done: "Ready",
  cancelled: "Cancelled",
  error: "Failed",
} as const
export const downloadsLayout = {
  buttonWidth: 3,
  width: 68,
  rowGap: 1,
  progressMinWidth: 4,
} as const

export const modelRemovalDependents = {
  clap: ["clap", "hybrid"],
  "music-clap": ["music-clap"],
  mert: ["mert", "mert-mixed", "hybrid"],
  "mert-mixed": ["mert", "mert-mixed", "hybrid"],
  muq: ["muq"],
  hybrid: ["clap", "mert", "mert-mixed", "hybrid"],
  translator: [],
} as const
