import { existsSync } from "node:fs"
import { LOCAL_ANALYZER_SCRIPT } from "../../src/constants/worker.mjs"
import { createLocalAnalyzer } from "../../src/local-analyzer.mjs"
import {
  discoveryProbe,
  modelCacheDirectory,
  modelChoices,
  projectPython,
} from "./constants/discovery"
import { singleLine } from "./format"
import type {
  AcousticModel,
  DiscoverySettings,
  LocalAnalyzer,
  WeightTarget,
} from "./types/discovery"

export function audioRuntime(settings: DiscoverySettings) {
  const env = process.env
  const fallbackPython = process.platform === "win32" ? "python" : "python3"
  const python =
    settings.python ||
    env.OBORO_PYTHON ||
    (existsSync(projectPython) ? projectPython : fallbackPython)

  return {
    python,
    modelCache:
      settings.modelCache || env.OBORO_MODEL_CACHE || modelCacheDirectory,
    device: settings.device || env.OBORO_DEVICE || "cpu",
    ffmpeg: settings.ffmpeg || env.OBORO_FFMPEG || "ffmpeg",
    ffprobe: settings.ffprobe || env.OBORO_FFPROBE || "ffprobe",
  }
}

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
) {
  const analyzer = openLocalAnalyzer(settings)

  try {
    const health = await analyzer.health({ signal })
    if (health.decoderAvailable !== true)
      throw new Error("FFmpeg or ffprobe lacks fd: decoding support.")

    if (["mert", "mert-mixed", "hybrid"].includes(model)) {
      const { modelCheckAudio } = await import("./model-check")
      await analyzer.embedAudio(
        modelCheckAudio(),
        model === "hybrid" ? "mert" : model,
        { signal },
      )
      if (model === "hybrid")
        await analyzer.embedText(discoveryProbe, "clap", { signal })
    } else {
      await analyzer.embedText(discoveryProbe, model, { signal })
    }

    return "Model loaded · FFmpeg and ffprobe available"
  } finally {
    await analyzer.close()
  }
}

export async function prepareWeights(
  settings: DiscoverySettings,
  target: WeightTarget,
  signal: AbortSignal,
) {
  if (target === "hybrid") {
    await prepareWeights(settings, "mert", signal)
    await prepareWeights(settings, "clap", signal)
    return "Hybrid weights ready"
  }

  const runtime = audioRuntime(settings)
  const child = Bun.spawn(
    [runtime.python, "-B", LOCAL_ANALYZER_SCRIPT, "--warmup", target],
    {
      env: audioEnvironment(runtime, settings.model),
      signal,
      stdout: "ignore",
      stderr: "pipe",
    },
  )
  const [status, messages] = await Promise.all([
    child.exited,
    new Response(child.stderr).text(),
  ])

  signal.throwIfAborted()
  if (status !== 0) {
    const details = messages.trim().split("\n").at(-1)
    throw new Error(
      details
        ? singleLine(details)
        : `Weight preparation exited with status ${status}.`,
    )
  }

  const label =
    modelChoices.find(({ id }) => id === target)?.label ?? "Russian translator"

  return `${label} weights ready`
}
