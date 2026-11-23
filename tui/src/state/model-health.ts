import { createEffect, createSignal, onCleanup } from "solid-js"
import { modelStartupChecks } from "../constants/models"
import { createModelTaskExecutor, settledModelPhase } from "../model-tasks"
import type { AcousticModel, WeightTarget } from "../types/discovery"
import type {
  ModelHealthOptions,
  ModelAvailabilityRecords,
  ModelResults,
} from "../types/models"
import type { ModelTaskKind } from "../types/model-installation"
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
    execute: createModelTaskExecutor({
      settings,
      availability,
      verify,
      download,
      remove,
      report,
    }),
    settled: (task, status) =>
      report(task.target, settledModelPhase(task, status)),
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

  function run(target: WeightTarget, kind: ModelTaskKind) {
    const pending = jobs.pending(target)
    if (pending) {
      jobs.cancel(target)
      if (pending.kind !== "check" || kind === "check") {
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
