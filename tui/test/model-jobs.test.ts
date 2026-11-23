import { expect, test } from "bun:test"
import { createRoot } from "solid-js"
import { createModelJobs } from "../src/state/model-jobs"

test("Model jobs keep click order, deduplicate requests and cancel queued or running work", async () => {
  const first = Promise.withResolvers<void>()
  const started: string[] = []
  const signals: AbortSignal[] = []
  const scope = createRoot((dispose) => ({
    dispose,
    jobs: createModelJobs({
      execute: async (task, signal, progress) => {
        started.push(task.target)
        signals.push(signal)
        progress({ stage: "weights", completed: 5, total: 10 })
        if (task.target === "clap") return first.promise
        await new Promise<void>((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          }),
        )
      },
      settled: () => {},
    }),
  }))
  try {
    scope.jobs.enqueue("clap", "install")
    scope.jobs.enqueue("music-clap", "install")
    scope.jobs.enqueue("muq", "install")
    scope.jobs.enqueue("music-clap", "install")
    expect(scope.jobs.tasks().map((task) => task.target)).toEqual([
      "clap",
      "music-clap",
      "muq",
    ])
    expect(started).toEqual(["clap"])
    expect(scope.jobs.tasks()[0].progress).toMatchObject({
      completed: 5,
      total: 10,
    })
    scope.jobs.cancel("muq")
    first.resolve()
    await Bun.sleep(0)
    expect(started).toEqual(["clap", "music-clap"])
    scope.jobs.cancel("music-clap")
    await Bun.sleep(0)
    expect(signals[1].aborted).toBe(true)
    expect(scope.jobs.tasks().map((task) => task.status)).toEqual([
      "done",
      "cancelled",
      "cancelled",
    ])
  } finally {
    scope.dispose()
  }
})

test("A failed installation does not stop subsequent jobs and can be retried", async () => {
  let failures = 0
  const scope = createRoot((dispose) => ({
    dispose,
    jobs: createModelJobs({
      execute: async (task) => {
        if (task.target === "clap" && failures++ === 0)
          throw new Error("Download interrupted")
      },
      settled: () => {},
    }),
  }))
  try {
    scope.jobs.enqueue("clap", "install")
    scope.jobs.enqueue("muq", "install")
    await Bun.sleep(0)
    expect(scope.jobs.tasks().map((task) => task.status)).toEqual([
      "error",
      "done",
    ])
    expect(scope.jobs.tasks()[0].error).toBe("Download interrupted")
    scope.jobs.enqueue("clap", "install")
    await Bun.sleep(0)
    expect(scope.jobs.tasks().every((task) => task.status === "done")).toBe(
      true,
    )
  } finally {
    scope.dispose()
  }
})

test("Explicit installs are FIFO ahead of waiting startup probes", async () => {
  const first = Promise.withResolvers<void>()
  const calls: string[] = []
  const scope = createRoot((dispose) => ({
    dispose,
    jobs: createModelJobs({
      execute: async (task) => {
        calls.push(`${task.kind}:${task.target}`)
        if (calls.length === 1) await first.promise
      },
      settled: () => {},
    }),
  }))
  try {
    scope.jobs.enqueue("clap", "check", true)
    scope.jobs.enqueue("mert", "check", true)
    scope.jobs.enqueue("muq", "install")
    scope.jobs.enqueue("music-clap", "install")
    first.resolve()
    await Bun.sleep(0)
    expect(calls).toEqual([
      "check:clap",
      "install:muq",
      "install:music-clap",
      "check:mert",
    ])
  } finally {
    scope.dispose()
  }
})
