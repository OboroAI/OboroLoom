import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { configDirectory } from "./catalog-files"
import { modelCacheDirectory, projectPython } from "./constants/discovery"
import {
  environmentRegistryFile,
  modelRuntimeDirectory,
} from "./constants/model-installation"
import type { DiscoverySettings } from "./types/discovery"
import type { ModelEnvironmentRegistry } from "./types/model-installation"

export function configuredAudioRuntime(settings: DiscoverySettings) {
  const env = process.env
  const fallbackPython = process.platform === "win32" ? "python" : "python3"
  return {
    python:
      settings.python ||
      env.OBORO_PYTHON ||
      (existsSync(projectPython) ? projectPython : fallbackPython),
    modelCache:
      settings.modelCache || env.OBORO_MODEL_CACHE || modelCacheDirectory,
    device: settings.device || env.OBORO_DEVICE || "cpu",
    ffmpeg: settings.ffmpeg || env.OBORO_FFMPEG || "ffmpeg",
    ffprobe: settings.ffprobe || env.OBORO_FFPROBE || "ffprobe",
  }
}

export function modelRuntimeRoot() {
  return join(configDirectory(), modelRuntimeDirectory)
}

export function audioRuntime(settings: DiscoverySettings) {
  const runtime = configuredAudioRuntime(settings)
  try {
    const registry: ModelEnvironmentRegistry = JSON.parse(
      readFileSync(join(modelRuntimeRoot(), environmentRegistryFile), "utf8"),
    )
    const saved = registry[settings.model === "muq" ? "muq" : "base"]
    if (saved?.sourcePython === runtime.python && existsSync(saved.python))
      return { ...runtime, python: saved.python }
  } catch {
    // A missing or incomplete installation falls back to the configured Python.
  }
  return runtime
}
