import { fileURLToPath } from "node:url"

export const externalDiscoverySources = new Set(["listenbrainz", "lastfm", "deezer", "open-audio"])
export const discoverySettingsFile = "discovery.json"
const standardModels = [
  { id: "metadata", key: "m", label: "Catalog metadata" },
  { id: "clap", key: "c", label: "CLAP" },
  { id: "music-clap", key: "u", label: "Music-CLAP" },
] as const

const experimentalModels = [
  { id: "mert", key: "s", label: "MERT" },
  { id: "mert-mixed", key: "x", label: "MERT Mixed" },
  { id: "muq", key: "n", label: "MuQ-MuLan" },
  { id: "hybrid", key: "h", label: "CLAP + MERT" },
] as const

export const modelChoices = [...standardModels, ...experimentalModels] as const
export const modelGroups = [
  { title: "Search model", choices: standardModels },
  { title: "Experimental", choices: experimentalModels },
] as const

export const searchDepths = ["fast", "balanced", "deep"] as const
export const audioDevices = ["cpu", "mps"] as const
export const audioFields = ["python", "modelCache", "ffmpeg", "ffprobe"] as const
const pythonPath = process.platform === "win32" ? "../../../.venv/Scripts/python.exe" : "../../../.venv/bin/python"
export const projectPython = fileURLToPath(new URL(pythonPath, import.meta.url))
export const modelCacheDirectory = fileURLToPath(new URL("../../../worker/.cache/huggingface", import.meta.url))
export const discoveryProbe = "ambient"

export const defaultDiscoverySettings = {
  listenBrainz: true,
  model: "metadata",
  depth: "balanced",
} as const
