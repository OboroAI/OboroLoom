import { fileURLToPath } from "node:url"

export const externalDiscoverySources = new Set([
  "listenbrainz",
  "lastfm",
  "deezer",
  "open-audio",
])
export const discoverySettingsFile = "discovery.json"
export const modelChoices = [
  { id: "metadata", key: "m", label: "Catalog metadata" },
  { id: "clap", key: "c", label: "CLAP" },
  { id: "music-clap", key: "u", label: "Music-CLAP" },
  { id: "mert", key: "s", label: "MERT · experimental audio" },
  { id: "mert-mixed", key: "x", label: "MERT Mixed · experimental audio" },
  { id: "muq", key: "n", label: "MuQ-MuLan · experimental" },
  { id: "hybrid", key: "h", label: "CLAP + MERT · experimental audio" },
] as const

export const searchDepths = ["fast", "balanced", "deep"] as const
export const audioDevices = ["cpu", "mps"] as const
export const audioFields = [
  "python",
  "modelCache",
  "ffmpeg",
  "ffprobe",
] as const
const pythonPath =
  process.platform === "win32"
    ? "../../../.venv/Scripts/python.exe"
    : "../../../.venv/bin/python"
export const projectPython = fileURLToPath(new URL(pythonPath, import.meta.url))
export const modelCacheDirectory = fileURLToPath(
  new URL("../../../worker/.cache/huggingface", import.meta.url),
)
export const discoveryProbe = "ambient"

export const defaultDiscoverySettings = {
  listenBrainz: true,
  model: "metadata",
  depth: "balanced",
} as const

export const discoveryToggles = [
  { key: "hideSeen", label: "Hide seen" },
  { key: "hideLibrary", label: "External only" },
  { key: "hideKnown", label: "Hide known" },
] as const

export const languageChoices = ["en", "ru"] as const
export const providerSwitchChoices = ["on", "off"] as const
