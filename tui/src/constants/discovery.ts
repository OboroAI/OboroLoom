import { fileURLToPath } from "node:url"

export const externalDiscoverySources = new Set([
  "listenbrainz",
  "lastfm",
  "deezer",
  "open-audio",
])
export const discoverySettingsFile = "discovery.json"
export const modelChoices = [
  { id: "metadata", label: "Catalog metadata" },
  { id: "clap", label: "CLAP" },
  { id: "music-clap", label: "Music-CLAP" },
  { id: "mert", label: "MERT · experimental audio" },
  { id: "mert-mixed", label: "MERT Mixed · experimental audio" },
  { id: "muq", label: "MuQ-MuLan · experimental" },
  { id: "hybrid", label: "CLAP + MERT · experimental audio" },
] as const

export const searchDepthChoices = [
  {
    id: "fast",
    title: "Fast",
    description: "Scan up to 72 tracks for a short list of up to 12 matches.",
  },
  {
    id: "balanced",
    title: "Balance",
    description: "Compare up to 200 tracks and return up to 24 matches.",
  },
  {
    id: "deep",
    title: "Deep",
    description:
      "Explore up to 400 tracks for up to 36 matches. Audio analysis can take longer.",
  },
] as const
export const searchDepths = searchDepthChoices.map(({ id }) => id)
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
