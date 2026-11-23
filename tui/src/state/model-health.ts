import { createEffect, createSignal, onCleanup } from "solid-js"
import { modelStartupChecks } from "../constants/models"
import { modelRemovalDependents } from "../constants/model-installation"
import type {
  AcousticModel,
  DiscoverySettings,
  WeightTarget,
} from "../types/discovery"
import type {
  ModelHealthOptions,
  ModelAvailability,
  ModelAvailabilityRecords,
  ModelResults,
} from "../types/models"
import type {
  ModelTask,
  ModelTaskKind,
  ModelProgressReporter,
} from "../types/model-installation"
import { createModelJobs } from "./model-jobs"

export function createModelHealth({
  settings,
  availability,
  verify,
  download,
  remove,
}: ModelHealthOptions) {
  const [results, setResults] = createSignal<ModelResults>({})
  const [known, setKnown] = createSignal<ModelAvailabilityRecords>({})
  const jobs = createModelJobs({
    execute,
    settled(task, status) {
      const phase =
        status === "done"
          ? task.kind === "remove"
            ? "cancelled"
            : "available"
          : status
      report(task.target, phase === "running" ? "checking" : phase)
    },
  })

  function report(target: WeightTarget, phase: ModelResults[WeightTarget]) {
    setResults((previous) => ({ ...previous, [target]: phase }))
  }

  createEffect(() => {
    const cache = availability()
    setKnown(
      Object.fromEntries(
        modelStartupChecks.map((model) => [model, cache.get(model)]),
      ),
    )
    onCleanup(
      cache.subscribe((model) => {
        setKnown((previous) => ({ ...previous, [model]: cache.get(model) }))
      }),
    )
  })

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

  function run(target: WeightTarget, kind: ModelTaskKind) {
    const pending = jobs.pending(target)
    if (pending) {
      if (pending.kind === "check" && kind !== "check") {
        jobs.cancel(target)
      } else {
        jobs.cancel(target)
        report(target, "cancelled")
        return
      }
    }
    report(target, "queued")
    jobs.enqueue(target, kind)
  }

  function reset() {
    jobs.reset()
    setResults({})
  }

  function inspect() {
    reset()
    const cache = availability()
    for (const target of modelStartupChecks) {
      if (cache.get(target)?.available) report(target, "available")
      else jobs.enqueue(target, "check", true)
    }
  }

  onCleanup(reset)
  return {
    results,
    tasks: jobs.tasks,
    dismiss: jobs.dismiss,
    pending: jobs.pending,
    available: (model: AcousticModel) => known()[model]?.available === true,
    downloaded: (model: AcousticModel) => known()[model]?.downloaded === true,
    run,
    inspect,
    reset,
    cancel: jobs.cancel,
    cancelAll: jobs.cancelAll,
  }
}
