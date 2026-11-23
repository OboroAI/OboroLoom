import { modelRemovalDependents } from "./constants/model-installation"
import { modelStartupChecks } from "./constants/models"
import type {
  ModelProgressReporter,
  ModelTask,
  ModelTaskOutcome,
} from "./types/model-installation"
import type { DiscoverySettings } from "./types/discovery"
import type {
  ModelAvailability,
  ModelPhase,
  ModelTaskExecutionOptions,
} from "./types/models"

export function isPendingModelTask(task: ModelTask) {
  return task.status === "running" || task.status === "queued"
}

export function settledModelPhase(
  task: ModelTask,
  status: ModelTaskOutcome,
): ModelPhase {
  if (status !== "done") return status
  return task.kind === "remove" ? "cancelled" : "available"
}

export function createModelTaskExecutor({
  settings,
  availability,
  verify,
  download,
  remove,
  report,
}: ModelTaskExecutionOptions) {
  async function execute(
    task: ModelTask,
    signal: AbortSignal,
    progress: ModelProgressReporter,
  ) {
    const configuration = { ...settings() }
    const cache = availability()
    if (task.target !== "translator") configuration.model = task.target

    try {
      if (task.kind === "remove") {
        await removeTask(configuration, task, cache, signal, progress)
        return
      }

      await prepareTask(configuration, task, cache, signal, progress)
    } catch (error) {
      if (!signal.aborted && task.target !== "translator")
        await cache.update(task.target, { available: false })
      throw error
    }
  }

  async function removeTask(
    configuration: DiscoverySettings,
    task: ModelTask,
    cache: ModelAvailability,
    signal: AbortSignal,
    progress: ModelProgressReporter,
  ) {
    report(task.target, "removing")
    for (const model of modelRemovalDependents[task.target])
      await cache.update(model, { available: false })

    signal.throwIfAborted()
    const models = await remove(configuration, task.target, signal, progress)
    signal.throwIfAborted()

    for (const model of modelStartupChecks) {
      if (models[model] === false)
        await cache.update(model, { available: false, downloaded: false })
    }
  }

  async function prepareTask(
    configuration: DiscoverySettings,
    task: ModelTask,
    cache: ModelAvailability,
    signal: AbortSignal,
    progress: ModelProgressReporter,
  ) {
    if (task.kind === "install") {
      report(task.target, "downloading")
      await download(configuration, task.target, signal, progress)
      signal.throwIfAborted()
      if (task.target !== "translator")
        await cache.update(task.target, { downloaded: true })
    }
    if (task.target === "translator") return

    report(task.target, "checking")
    progress({ stage: "checking" })
    await verify(configuration, task.target, signal)
    signal.throwIfAborted()
    await cache.update(task.target, { available: true, downloaded: true })
  }

  return execute
}
