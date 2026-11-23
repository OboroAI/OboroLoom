import { expect, test } from "bun:test"
import { chmod, copyFile, rm } from "node:fs/promises"
import { join } from "node:path"
import { createRoot } from "solid-js"
import { defaultDiscoverySettings } from "../src/constants/discovery"
import { modelStartupChecks } from "../src/constants/models"
import { loadMusicCore } from "../src/core"
import { observeModelAvailability } from "../src/model-analyzer"
import { loadModelAvailability } from "../src/model-availability"
import { createModelHealth } from "../src/state/model-health"
import type { LocalAnalyzer } from "../src/types/discovery"
import type { ModelAvailability } from "../src/types/models"
import { withCleanConfig } from "../test-support/app"
import { memoryModelAvailability } from "../test-support/models"

function startChecks(cache: ModelAvailability, calls: string[]) {
  return createRoot((dispose) => ({
    dispose,
    health: createModelHealth({
      remove: async () => ({}),
      settings: () => defaultDiscoverySettings,
      availability: () => cache,
      verify: async (_settings, model) => {
        calls.push(model)
        return "Ready"
      },
      download: async () => {
        throw new Error("Unexpected download")
      },
    }),
  }))
}

async function waitForChecks(scope: ReturnType<typeof startChecks>) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (
      modelStartupChecks.every(
        (model) => scope.health.results()[model] === "available",
      )
    )
      return
    await Bun.sleep(5)
  }
  throw new Error("Model checks did not finish")
}

test("Verified models survive restarts; only an invalidated mode is checked next time", async () => {
  await withCleanConfig(async () => {
    const cache = await loadModelAvailability(defaultDiscoverySettings)
    const firstCalls: string[] = []
    const first = startChecks(cache, firstCalls)
    try {
      first.health.inspect()
      await waitForChecks(first)
      expect(firstCalls).toEqual(modelStartupChecks)
    } finally {
      first.dispose()
    }

    const reopened = await loadModelAvailability(defaultDiscoverySettings)
    const nextCalls: string[] = []
    const next = startChecks(reopened, nextCalls)
    try {
      next.health.inspect()
      expect(nextCalls).toEqual([])
      expect(next.health.available("clap")).toBe(true)
      expect(next.health.downloaded("clap")).toBe(true)

      await reopened.update("music-clap", { available: false })
      expect(next.health.available("music-clap")).toBe(false)
      expect(next.health.downloaded("music-clap")).toBe(true)
      expect(nextCalls).toEqual([])
    } finally {
      next.dispose()
    }

    const restarted = startChecks(
      await loadModelAvailability(defaultDiscoverySettings),
      nextCalls,
    )
    try {
      restarted.health.inspect()
      await waitForChecks(restarted)
      expect(nextCalls).toEqual(["music-clap"])
    } finally {
      restarted.dispose()
    }

    const changedRuntime = await loadModelAvailability(
      { ...defaultDiscoverySettings, python: "different-python" },
      cache,
    )
    expect(changedRuntime.get("clap")).toBeUndefined()
    const sameRuntime = await loadModelAvailability(
      { ...defaultDiscoverySettings, model: "mert", depth: "deep" },
      cache,
    )
    expect(sameRuntime).toBe(cache)
  })
})

test("Inference failures invalidate the model and dependent modes; cancellation and bad input do not", async () => {
  const cache = memoryModelAvailability()
  for (const model of modelStartupChecks)
    await cache.update(model, { available: true, downloaded: true })

  let failure: Error = Object.assign(new Error("Invalid audio"), {
    status: 422,
  })
  const local: LocalAnalyzer = {
    health: async () => ({ decoderAvailable: true }),
    embedText: async () => {
      throw failure
    },
    embedAudio: async () => {
      throw failure
    },
    close: async () => {},
  }
  const analyzer = observeModelAvailability(local, "hybrid", cache)
  await expect(
    analyzer.embedAudio(Buffer.from("audio"), "clap", {}),
  ).rejects.toThrow("Invalid audio")
  expect(cache.get("clap")?.available).toBe(true)

  failure = new Error("Model load failed")
  const controller = new AbortController()
  controller.abort()
  await expect(
    analyzer.embedText("ambient", "clap", { signal: controller.signal }),
  ).rejects.toThrow("Model load failed")
  expect(cache.get("clap")?.available).toBe(true)

  await expect(analyzer.embedText("ambient", "clap", {})).rejects.toThrow(
    "Model load failed",
  )
  expect(cache.get("clap")).toEqual({ available: false, downloaded: true })
  expect(cache.get("hybrid")?.available).toBe(false)
  expect(cache.get("mert")?.available).toBe(true)
})

test("Worker weight metadata restores the download action only when weights are absent", async () => {
  const cache = memoryModelAvailability()
  await cache.update("clap", { available: true, downloaded: true })
  const analyzer = observeModelAvailability(
    {
      health: async () => ({
        models: {
          clap: { enabled: true, cached: false },
          mert: { enabled: false, cached: true },
        },
      }),
      embedText: async () => undefined,
      embedAudio: async () => undefined,
      close: async () => {},
    },
    "clap",
    cache,
  )

  await analyzer.health({})
  expect(cache.get("clap")).toEqual({ available: false, downloaded: false })
  expect(cache.get("mert")).toEqual({ available: false, downloaded: true })
  expect(cache.get("hybrid")).toEqual({ available: false, downloaded: false })
})

test.skipIf(process.platform === "win32")(
  "A real search failure persists unavailability without touching unrelated models",
  async () => {
    await withCleanConfig(async (directory) => {
      const interpreter = join(directory, "analyzer")
      await copyFile(
        new URL("../test-support/analyzer.mjs", import.meta.url),
        interpreter,
      )
      await chmod(interpreter, 0o700)
      const weights = join(directory, "weights")
      await Bun.write(join(weights, "clap"), "")
      const initial = await loadMusicCore()
      const configured = await initial.configure({
        listenBrainz: false,
        model: "clap",
        python: interpreter,
        modelCache: weights,
      })
      const audio = join(directory, "track.wav")
      await Bun.write(audio, "Fixture audio")
      const core = await configured.addTrack({
        title: "Ambient",
        artist: "Test",
        file: audio,
      })

      try {
        await core.modelAvailability.update("clap", {
          available: true,
          downloaded: true,
        })
        await core.modelAvailability.update("music-clap", {
          available: true,
          downloaded: true,
        })
        expect((await core.search({ text: "ambient" })).model).toBe("clap")
        await expect(
          core.search({ text: "ambient", model: "mert" }),
        ).rejects.toThrow("reference track")
        expect(core.modelAvailability.get("clap")?.available).toBe(true)

        await rm(join(weights, "clap"))
        await expect(core.search({ text: "different query" })).rejects.toThrow(
          "Test weights are missing",
        )
        const reopened = await loadMusicCore()
        expect(reopened.modelAvailability.get("clap")?.available).toBe(false)
        expect(reopened.modelAvailability.get("music-clap")?.available).toBe(
          true,
        )
        await reopened.close()
      } finally {
        await core.close()
        await configured.close()
        await initial.close()
      }
    })
  },
)
