import { modelDependencies, modelStartupChecks } from "./constants/models"
import type {
  AcousticModel,
  AnalyzerHealth,
  LocalAnalyzer,
} from "./types/discovery"
import type { ModelAvailability } from "./types/models"

export function observeModelAvailability(
  analyzer: LocalAnalyzer,
  selected: AcousticModel,
  availability: ModelAvailability,
): LocalAnalyzer {
  async function rememberWeights(health: AnalyzerHealth) {
    for (const mode of modelStartupChecks) {
      const cached = modelDependencies[mode].map(
        (model) => health.models?.[model]?.cached,
      )
      if (cached.every((value) => typeof value === "boolean")) {
        const downloaded = cached.every(Boolean)
        await availability.update(mode, {
          downloaded,
          ...(!downloaded && { available: false }),
        })
      }
    }
  }

  async function invalidate(model: AcousticModel) {
    const affected = modelStartupChecks.filter(
      (id) =>
        id === selected || modelDependencies[id].some((name) => name === model),
    )
    await Promise.all(
      affected.map((id) => availability.update(id, { available: false })),
    )
  }

  async function run<T>(
    model: AcousticModel,
    signal: AbortSignal | undefined,
    operation: () => Promise<T>,
  ) {
    try {
      return await operation()
    } catch (error) {
      const inputError =
        error instanceof Error &&
        "status" in error &&
        typeof error.status === "number" &&
        error.status >= 400 &&
        error.status < 500
      if (!signal?.aborted && !inputError) await invalidate(model)
      throw error
    }
  }

  return {
    async health(options) {
      const health = await run(selected, options.signal, () =>
        analyzer.health(options),
      )
      if (!options.signal?.aborted) {
        await rememberWeights(health)
        if (health.decoderAvailable === false) await invalidate(selected)
        for (const model of modelDependencies[selected]) {
          if (health.models && health.models[model]?.enabled !== true)
            await invalidate(model)
        }
      }

      return health
    },
    embedText: (text, model, options) =>
      run(model, options.signal, () =>
        analyzer.embedText(text, model, options),
      ),
    embedAudio: (audio, model, options) =>
      run(model, options.signal, () =>
        analyzer.embedAudio(audio, model, options),
      ),
    close: () => analyzer.close(),
  }
}
