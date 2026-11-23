import { expect, test } from "bun:test"
import { createRoot } from "solid-js"
import { rm } from "node:fs/promises"
import { loadMusicCore } from "../src/core"
import { createProviderHealth } from "../src/state/provider-health"
import { withCleanConfig } from "../test-support/app"

test("Checks are independent, deduplicated and ignore replies after cancellation or configuration changes", async () => {
  await withCleanConfig(async () => {
    const loaded = await loadMusicCore()
    const old = Promise.withResolvers<string>()
    const fresh = Promise.withResolvers<string>()
    let calls = 0
    const core = {
      ...loaded,
      checkProvider: async (id: string) => {
        if (id === "deezer") throw new Error("Deezer: HTTP 503")
        calls++
        return calls === 1 ? old.promise : fresh.promise
      },
    }
    const scope = createRoot(dispose => ({ health: createProviderHealth(() => core), dispose }))

    try {
      const pending = scope.health.check("listenbrainz")
      await scope.health.check("listenbrainz")
      expect(calls).toBe(1)
      expect(scope.health.results().listenbrainz?.phase).toBe("checking")
      await scope.health.check("deezer")
      expect(scope.health.results().deezer).toMatchObject({ phase: "error", message: "Deezer: HTTP 503" })

      scope.health.cancel("listenbrainz")
      expect(scope.health.results().listenbrainz?.phase).toBe("cancelled")
      scope.health.invalidate("listenbrainz")
      const replacement = scope.health.check("listenbrainz")
      fresh.resolve("New settings verified")
      await replacement
      old.resolve("Old result must be discarded")
      await pending
      expect(scope.health.results().listenbrainz).toMatchObject({ phase: "available", message: "New settings verified" })
      expect(scope.health.results().listenbrainz?.checkedAt).toBeNumber()
    } finally {
      scope.dispose()
    }
  })
})

test("Local checks reread missing, empty, invalid and repaired catalogs without altering the loaded library", async () => {
  await withCleanConfig(async () => {
    const core = await loadMusicCore()
    const scope = createRoot(dispose => ({ health: createProviderHealth(() => core), dispose }))

    try {
      await scope.health.check("local")
      expect(scope.health.results().local?.phase).toBe("missing")
      await Bun.write(core.path, "[]")
      await scope.health.check("local")
      expect(scope.health.results().local).toMatchObject({ phase: "empty", count: 0 })
      await Bun.write(core.path, "{")
      await scope.health.check("local")
      expect(scope.health.results().local?.phase).toBe("error")
      await Bun.write(core.path, JSON.stringify([{ id: "one", title: "Test", artist: "Artist" }]))
      await scope.health.check("local")
      expect(scope.health.results().local).toMatchObject({ phase: "available", count: 1 })
      expect(core.library).toHaveLength(0)
      expect(await core.checkProvider("local", new AbortController().signal)).toBe("1 track")
      await rm(core.path)
      await scope.health.check("local")
      expect(scope.health.results().local?.phase).toBe("missing")
    } finally {
      scope.dispose()
    }
  })
})

test("Disposing health state aborts pending work and prevents late results", async () => {
  await withCleanConfig(async () => {
    const loaded = await loadMusicCore()
    const reply = Promise.withResolvers<string>()
    let requestSignal: AbortSignal | undefined
    const core = { ...loaded, checkProvider: (_id: string, signal: AbortSignal) => {
      requestSignal = signal
      return reply.promise
    } }
    const scope = createRoot(dispose => ({ health: createProviderHealth(() => core), dispose }))
    const pending = scope.health.check("listenbrainz")
    scope.dispose()
    expect(requestSignal?.aborted).toBe(true)
    reply.resolve("Too late")
    await pending
    expect(scope.health.results()).toEqual({})
  })
})
