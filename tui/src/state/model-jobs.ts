import { createSignal, onCleanup } from "solid-js"
import { errorMessage } from "../format"
import { isPendingModelTask } from "../model-tasks"
import type { WeightTarget } from "../types/discovery"
import type {
  ModelJobOptions,
  ModelTask,
  ModelTaskKind,
  ModelTaskOutcome,
} from "../types/model-installation"

export function createModelJobs(options: ModelJobOptions) {
  const [tasks, setTasks] = createSignal<ModelTask[]>([])
  let current: AbortController | undefined
  let currentId: number | undefined
  let sequence = 0
  let generation = 0

  function update(id: number, patch: Partial<ModelTask>) {
    setTasks((items) =>
      items.map((task) => (task.id === id ? { ...task, ...patch } : task)),
    )
  }

  async function next() {
    if (current) return

    const task = tasks().find((item) => item.status === "queued")
    if (!task) return

    const controller = new AbortController()
    const version = generation
    current = controller
    currentId = task.id
    update(task.id, { status: "running" })
    let status: ModelTaskOutcome = "done"
    let error: string | undefined

    try {
      await options.execute(task, controller.signal, (progress) => {
        if (
          current === controller &&
          version === generation &&
          !controller.signal.aborted
        )
          update(task.id, { progress })
      })
      controller.signal.throwIfAborted()
    } catch (cause) {
      status = controller.signal.aborted ? "cancelled" : "error"
      if (status === "error") error = errorMessage(cause)
    }

    // Reset or replacement retires the result, but the process still owns the queue.
    const replaced = tasks().some(
      (item) => item.target === task.target && item.id > task.id,
    )
    if (version === generation && !replaced) {
      update(task.id, { status, error })
      options.settled(task, status)
    }

    current = undefined
    currentId = undefined
    void next()
  }

  function enqueue(
    target: WeightTarget,
    kind: ModelTaskKind,
    automatic = false,
  ) {
    if (pending(target)) return

    const task: ModelTask = {
      id: ++sequence,
      target,
      kind,
      automatic,
      status: "queued",
      progress: { stage: "queued" },
    }

    setTasks((items) => {
      const kept = items.filter(
        (item) => item.target !== target || item.status === "running",
      )
      const index = automatic
        ? -1
        : kept.findIndex((item) => item.automatic && item.status === "queued")
      if (index === -1) return [...kept, task]

      return [...kept.slice(0, index), task, ...kept.slice(index)]
    })
    void next()
  }

  function pending(target: WeightTarget) {
    return tasks().find(
      (task) => task.target === target && isPendingModelTask(task),
    )
  }

  function cancel(target: WeightTarget) {
    const task = pending(target)
    if (!task) return

    update(task.id, { status: "cancelled" })
    if (task.id === currentId) current?.abort()
    else {
      options.settled(task, "cancelled")
    }
  }

  function cancelAll() {
    const active = tasks().filter(isPendingModelTask)
    for (const task of active) cancel(task.target)

    return active.length > 0
  }

  function reset() {
    generation++
    current?.abort()
    setTasks([])
  }

  function dismiss(id?: number) {
    setTasks((items) =>
      items.filter(
        (task) =>
          (id !== undefined && task.id !== id) ||
          task.kind === "check" ||
          isPendingModelTask(task),
      ),
    )
  }

  onCleanup(reset)
  return { tasks, enqueue, pending, cancel, cancelAll, reset, dismiss }
}
