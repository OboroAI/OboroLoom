import { expect, test } from "bun:test"
import { createRoot } from "solid-js"
import { defaultDiscoverySettings } from "../src/constants/discovery"
import { createModelHealth } from "../src/state/model-health"
import { memoryModelAvailability } from "../test-support/models"

test("Model startup checks are sequential and never download weights", async () => {
  const first = Promise.withResolvers<string>()
  const calls: string[] = []
  let downloads = 0
  const cache = memoryModelAvailability()
  const scope = createRoot((dispose) => ({
    dispose,
    health: createModelHealth({
      remove: async () => ({}),
      settings: () => defaultDiscoverySettings,
      availability: () => cache,
      verify: async (_settings, model) => {
        calls.push(model)
        if (model === "clap") return first.promise
        if (model === "muq") throw new Error("Missing dependency")
        return "Ready"
      },
      download: async () => {
        downloads++
        return "Downloaded"
      },
    }),
  }))

  try {
    scope.health.inspect()
    expect(calls).toEqual(["clap"])
    expect(scope.health.results().clap).toBe("checking")
    first.resolve("Ready")
    await Bun.sleep(0)
    expect(calls).toEqual([
      "clap",
      "music-clap",
      "mert",
      "mert-mixed",
      "muq",
      "hybrid",
    ])
    expect(scope.health.results()).toMatchObject({
      clap: "available",
      muq: "error",
      hybrid: "available",
    })
    expect(downloads).toBe(0)
  } finally {
    scope.dispose()
  }
})

test("Model cancellation and runtime reset discard stale results", async () => {
  const reply = Promise.withResolvers<string>()
  const fresh = Promise.withResolvers<string>()
  const signals: AbortSignal[] = []
  const cache = memoryModelAvailability()
  const scope = createRoot((dispose) => ({
    dispose,
    health: createModelHealth({
      remove: async () => ({}),
      settings: () => defaultDiscoverySettings,
      availability: () => cache,
      verify: (_settings, _model, signal) => {
        signals.push(signal)
        return signals.length === 1 ? reply.promise : fresh.promise
      },
      download: async () => "Downloaded",
    }),
  }))

  try {
    scope.health.run("clap", "check")
    scope.health.run("clap", "check")
    expect(signals[0].aborted).toBe(true)
    expect(scope.health.results().clap).toBe("cancelled")
    scope.health.reset()
    scope.health.run("clap", "check")
    expect(signals).toHaveLength(1)
    reply.resolve("Old success")
    await Bun.sleep(0)
    expect(signals).toHaveLength(2)
    fresh.reject(new Error("New environment is unavailable"))
    await Bun.sleep(0)
    expect(scope.health.results().clap).toBe("error")
  } finally {
    scope.dispose()
  }
})

test("Downloading targets the card model and only successful inference makes it available", async () => {
  const weights = Promise.withResolvers<string>()
  const check = Promise.withResolvers<string>()
  const calls: string[] = []
  const cache = memoryModelAvailability()
  const scope = createRoot((dispose) => ({
    dispose,
    health: createModelHealth({
      remove: async () => ({}),
      settings: () => defaultDiscoverySettings,
      availability: () => cache,
      download: (settings, target) => {
        calls.push(`download:${settings.model}:${target}`)
        return weights.promise
      },
      verify: (settings, target) => {
        calls.push(`check:${settings.model}:${target}`)
        return check.promise
      },
    }),
  }))

  try {
    scope.health.run("mert", "install")
    expect(scope.health.results().mert).toBe("downloading")
    weights.resolve("Downloaded")
    await Bun.sleep(0)
    expect(scope.health.results().mert).toBe("checking")
    expect(scope.health.downloaded("mert")).toBe(true)
    expect(scope.health.available("mert")).toBe(false)
    check.resolve("Ready")
    await Bun.sleep(0)
    expect(scope.health.results().mert).toBe("available")
    expect(calls).toEqual(["download:mert:mert", "check:mert:mert"])
  } finally {
    scope.dispose()
  }
})

test("Disposing model diagnostics aborts work and never starts queued models", async () => {
  const reply = Promise.withResolvers<string>()
  let signal: AbortSignal | undefined
  let calls = 0
  const cache = memoryModelAvailability()
  const scope = createRoot((dispose) => ({
    dispose,
    health: createModelHealth({
      remove: async () => ({}),
      settings: () => defaultDiscoverySettings,
      availability: () => cache,
      verify: (_settings, _model, current) => {
        signal = current
        calls++
        return reply.promise
      },
      download: async () => "Downloaded",
    }),
  }))
  scope.health.inspect()
  scope.dispose()
  expect(signal?.aborted).toBe(true)
  reply.resolve("Too late")
  await Bun.sleep(0)
  expect(calls).toBe(1)
  expect(scope.health.results()).toEqual({})
})

test("Interrupted removal invalidates every mode sharing the affected weights", async () => {
  const cache = memoryModelAvailability()
  for (const model of ["clap", "mert", "mert-mixed", "hybrid"] as const)
    await cache.update(model, { available: true, downloaded: true })
  let removing = false
  const scope = createRoot((dispose) => ({
    dispose,
    health: createModelHealth({
      settings: () => defaultDiscoverySettings,
      availability: () => cache,
      verify: async () => "Ready",
      download: async () => "Downloaded",
      remove: async (_settings, _target, signal) => {
        removing = true
        return new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          }),
        )
      },
    }),
  }))
  try {
    scope.health.run("mert", "remove")
    await Bun.sleep(0)
    expect(removing).toBe(true)
    scope.health.cancel("mert")
    await Bun.sleep(0)
    for (const model of ["mert", "mert-mixed", "hybrid"] as const)
      expect(cache.get(model)?.available).toBe(false)
    expect(cache.get("clap")?.available).toBe(true)
    expect(scope.health.results().mert).toBe("cancelled")
  } finally {
    scope.dispose()
  }
})

test("Failed inference keeps downloaded weights for repair but disables selection", async () => {
  const cache = memoryModelAvailability()
  const scope = createRoot((dispose) => ({
    dispose,
    health: createModelHealth({
      settings: () => defaultDiscoverySettings,
      availability: () => cache,
      download: async () => "Downloaded",
      verify: async () => {
        throw new Error("Backend cannot load")
      },
      remove: async () => ({}),
    }),
  }))

  try {
    scope.health.run("muq", "install")
    await Bun.sleep(0)

    expect(cache.get("muq")).toEqual({ available: false, downloaded: true })
    expect(scope.health.results().muq).toBe("error")
    expect(scope.health.tasks()[0].error).toBe("Backend cannot load")
  } finally {
    scope.dispose()
  }
})

test("Translator installation preserves the selected mode and skips acoustic verification", async () => {
  const cache = memoryModelAvailability()
  const calls: string[] = []
  const scope = createRoot((dispose) => ({
    dispose,
    health: createModelHealth({
      settings: () => ({ ...defaultDiscoverySettings, model: "mert" }),
      availability: () => cache,
      download: async (settings, target) => {
        calls.push(`${settings.model}:${target}`)
        return "Downloaded"
      },
      verify: async () => {
        throw new Error("Translator is not an acoustic model")
      },
      remove: async () => ({}),
    }),
  }))

  try {
    scope.health.run("translator", "install")
    await Bun.sleep(0)

    expect(calls).toEqual(["mert:translator"])
    expect(scope.health.results().translator).toBe("available")
    expect(scope.health.tasks()[0].status).toBe("done")
    expect(cache.get("mert")).toBeUndefined()
  } finally {
    scope.dispose()
  }
})

test("Successful removal clears missing shared weights without certifying other modes", async () => {
  const cache = memoryModelAvailability()
  for (const model of ["clap", "mert", "mert-mixed", "hybrid"] as const)
    await cache.update(model, { available: true, downloaded: true })
  const scope = createRoot((dispose) => ({
    dispose,
    health: createModelHealth({
      settings: () => defaultDiscoverySettings,
      availability: () => cache,
      download: async () => "Downloaded",
      verify: async () => "Ready",
      remove: async () => ({
        clap: true,
        mert: false,
        "mert-mixed": false,
        hybrid: false,
        muq: true,
      }),
    }),
  }))

  try {
    scope.health.run("mert", "remove")
    await Bun.sleep(0)

    for (const model of ["mert", "mert-mixed", "hybrid"] as const)
      expect(cache.get(model)).toEqual({ available: false, downloaded: false })
    expect(cache.get("clap")).toEqual({ available: true, downloaded: true })
    expect(cache.get("muq")).toBeUndefined()
    expect(scope.health.tasks()[0].status).toBe("done")
  } finally {
    scope.dispose()
  }
})

test("Clearing a cancelled download does not leave its model in downloading state", async () => {
  const process = Promise.withResolvers<string>()
  const cache = memoryModelAvailability()
  const scope = createRoot((dispose) => ({
    dispose,
    health: createModelHealth({
      settings: () => defaultDiscoverySettings,
      availability: () => cache,
      download: () => process.promise,
      verify: async () => "Ready",
      remove: async () => ({}),
    }),
  }))

  try {
    scope.health.run("clap", "install")
    scope.health.cancel("clap")
    scope.health.dismiss()
    process.resolve("Cancelled process exited")
    await Bun.sleep(0)

    expect(scope.health.tasks()).toEqual([])
    expect(scope.health.results().clap).toBe("cancelled")
    expect(cache.get("clap")).toBeUndefined()
  } finally {
    process.resolve("Cleanup")
    scope.dispose()
  }
})
