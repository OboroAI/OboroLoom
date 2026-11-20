import { fileURLToPath } from "node:url"

export const discoverySettingsFile = "discovery.json"
export const modelChoices = [
  { id: "metadata", key: "m", label: "Catalog metadata" },
  { id: "clap", key: "c", label: "CLAP" },
  { id: "music-clap", key: "u", label: "Music-CLAP" },
] as const

export const searchDepths = ["fast", "balanced", "deep"] as const
export const audioDevices = ["cpu", "mps"] as const
export const audioFields = ["python", "modelCache", "ffmpeg", "ffprobe"] as const
const pythonPath = process.platform === "win32" ? "../../../.venv/Scripts/python.exe" : "../../../.venv/bin/python"
export const projectPython = fileURLToPath(new URL(pythonPath, import.meta.url))
export const modelCacheDirectory = fileURLToPath(new URL("../../../worker/.cache/huggingface", import.meta.url))
export const discoveryProbe = "ambient"

export const defaultDiscoverySettings = {
  listenBrainz: false,
  model: "metadata",
  depth: "balanced",
} as const
