import { configuredAudioRuntime, modelRuntimeRoot } from "./audio-runtime"
import { runModelProcess } from "./model-process"
import type { DiscoverySettings, WeightTarget } from "./types/discovery"
import type { ModelProgressReporter } from "./types/model-installation"

export async function inspectModelStorage(
  settings: DiscoverySettings,
  signal: AbortSignal,
) {
  const runtime = configuredAudioRuntime(settings)
  const result = await runModelProcess({
    python: runtime.python,
    args: ["inventory", "--cache", runtime.modelCache],
    signal,
    onProgress: () => {},
  })

  return result?.storage ?? {}
}

export async function installModel(
  settings: DiscoverySettings,
  target: WeightTarget,
  signal: AbortSignal,
  onProgress: ModelProgressReporter,
) {
  const runtime = configuredAudioRuntime(settings)
  await runModelProcess({
    python: runtime.python,
    args: [
      "install",
      "--target",
      target,
      "--state-dir",
      modelRuntimeRoot(),
      "--cache",
      runtime.modelCache,
      "--python",
      runtime.python,
    ],
    signal,
    onProgress,
  })
  return "Installed"
}

export async function removeModel(
  settings: DiscoverySettings,
  target: WeightTarget,
  signal: AbortSignal,
  onProgress: ModelProgressReporter,
) {
  const runtime = configuredAudioRuntime(settings)
  const result = await runModelProcess({
    python: runtime.python,
    args: [
      "remove",
      "--target",
      target,
      "--state-dir",
      modelRuntimeRoot(),
      "--cache",
      runtime.modelCache,
    ],
    signal,
    onProgress,
  })
  return result?.models ?? {}
}
