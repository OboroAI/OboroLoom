import { createLocalAnalyzer } from "../../src/local-analyzer.mjs"
import { discoveryProbe } from "./constants/discovery"
import { audioRuntime } from "./audio-runtime"
import { installModel } from "./model-installation"
import type { ModelProgressReporter } from "./types/model-installation"
export { audioRuntime } from "./audio-runtime"
import { observeModelAvailability } from "./model-analyzer"
import type { ModelAvailability } from "./types/models"
import type {
  AcousticModel,
  DiscoverySettings,
  LocalAnalyzer,
  WeightTarget,
} from "./types/discovery"

function audioEnvironment(
  runtime: ReturnType<typeof audioRuntime>,
  model: DiscoverySettings["model"],
) {
  return {
    ...process.env,
    ...(["mert", "mert-mixed", "hybrid"].includes(model) && {
      OBORO_ENABLE_MERT: "1",
    }),
    ...(model === "muq" && { OBORO_ENABLE_MUQ: "1" }),
    OBORO_MODEL_CACHE: runtime.modelCache,
    OBORO_DEVICE: runtime.device,
    OBORO_FFMPEG: runtime.ffmpeg,
    OBORO_FFPROBE: runtime.ffprobe,
  }
}

export function openLocalAnalyzer(settings: DiscoverySettings) {
  const runtime = audioRuntime(settings)

  return createLocalAnalyzer({
    python: runtime.python,
    env: audioEnvironment(runtime, settings.model),
    stderr: "pipe",
  }) as LocalAnalyzer
}

export async function verifyLocalAnalyzer(
  settings: DiscoverySettings,
  model: AcousticModel,
  signal: AbortSignal,
  availability?: ModelAvailability,
) {
  const local = openLocalAnalyzer({ ...settings, model })
  const analyzer = availability
    ? observeModelAvailability(local, model, availability)
    : local

  try {
    const health = await analyzer.health({ signal })
    if (health.decoderAvailable !== true)
      throw new Error("FFmpeg or FFprobe lacks fd: decoding support.")

    const { modelCheckAudio } = await import("./model-check")
    const audio = modelCheckAudio()
    await analyzer.embedAudio(audio, model === "hybrid" ? "mert" : model, {
      signal,
    })
    if (model === "hybrid") await analyzer.embedAudio(audio, "clap", { signal })
    if (!["mert", "mert-mixed"].includes(model))
      await analyzer.embedText(
        discoveryProbe,
        model === "hybrid" ? "clap" : model,
        { signal },
      )

    return "Model loaded · FFmpeg and FFprobe available"
  } finally {
    await analyzer.close()
  }
}

export function prepareWeights(
  settings: DiscoverySettings,
  target: WeightTarget,
  signal: AbortSignal,
  onProgress: ModelProgressReporter = () => {},
) {
  return installModel(settings, target, signal, onProgress)
}
