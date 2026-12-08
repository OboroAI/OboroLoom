import { expect, spyOn, test } from "bun:test"
import { chmod, copyFile, readFile } from "node:fs/promises"
import { join } from "node:path"
import { testRender } from "@opentui/solid"
import { loadMusicCore } from "../src/core"
import { App } from "../src/tui"
import { waitForUpdate, withCleanConfig } from "../test-support/app"
import { waitForProviderIndicator } from "../test-support/providers"
import { colors } from "../src/constants/tui"
import { clickText } from "../test-support/navigation"

test("ListenBrainz starts enabled and can be verified, searched and disabled before connecting music", async () => {
  const recording = "00000000-0000-0000-0000-000000000001"
  async function fetchRecording(input: Parameters<typeof fetch>[0]) {
    const url = new URL(String(input))
    if (url.hostname === "api.deezer.com") return Response.json({ data: [] })
    if (url.origin !== "https://api.listenbrainz.org") throw new Error("Audio unavailable in test")
    expect(url.origin).toBe("https://api.listenbrainz.org")

    if (url.pathname.endsWith("/tags")) {
      expect(url.searchParams.get("tag")).toBe("ambient")

      return Response.json([{ recording_mbid: recording }])
    }

    expect(url.pathname).toBe("/1/metadata/recording/")

    return Response.json({ [recording]: { recording: { name: "Distant Signal" }, artist: { name: "Synth Lab" } } })
  }

  const requests = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(fetchRecording, { preconnect: fetch.preconnect }),
  )

  try {
    await withCleanConfig(async () => {
      const core = await loadMusicCore()
      await using ui = await testRender(() => <App core={core} />, { width: 136, height: 24, useMouse: true })

      ui.mockInput.pressKey("5")
      await waitForProviderIndicator(ui, "ListenBrainz", colors.success)
      const providers = ui.captureCharFrame()
      expect(providers).toMatch(/ListenBrainz +On.*Local tracks +Catalog/)
      const listenBrainzCalls = () => requests.mock.calls.filter(([input]) => new URL(String(input)).hostname === "api.listenbrainz.org").length
      expect(listenBrainzCalls()).toBe(2)

      const testRow = providers.split("\n").findIndex((line) => line.includes("Test connection"))
      const testColumn = providers.split("\n")[testRow].indexOf("Test connection")
      await ui.mockMouse.click(testColumn, testRow)
      await ui.waitFor(() => listenBrainzCalls() === 4)
      await waitForProviderIndicator(ui, "ListenBrainz", colors.success)
      ui.mockInput.pressKey("1")
      await ui.waitForFrame((frame) => frame.includes('Try "ambient" or "jazz"'))
      ui.mockInput.pressKey("/")
      await ui.mockInput.typeText("ambient")
      ui.mockInput.pressEnter()
      await waitForUpdate(ui, "Distant Signal")

      ui.mockInput.pressKey("2")
      await ui.waitForFrame((frame) => frame.includes("Filter library") && frame.includes("No tracks yet."))

      const reopened = await loadMusicCore()
      expect(reopened.catalog).toBe("missing")
      expect(reopened.discovery.settings.listenBrainz).toBe(true)
      const connected = await reopened.addTrack({ title: "Local Drone", artist: "Aster", genre: "ambient" })
      const results = await connected.search({ text: "ambient" })
      expect(results.results.map(({ title }) => title).sort()).toEqual(["Distant Signal", "Local Drone"])

      const merged = await connected.addTrack({
        title: "Distant Signal", artist: "Synth Lab feat. Aster", recordingMbid: recording,
      })
      const combined = await merged.search({ text: "ambient" })
      expect(combined.results).toHaveLength(2)
      expect(combined.results.find(({ recordingMbid }) => recordingMbid === recording)).toMatchObject({
        artist: "Synth Lab feat. Aster",
        candidateSources: ["local", "listenbrainz-tag:ambient"],
        url: `https://musicbrainz.org/recording/${recording}`,
      })

      ui.mockInput.pressKey("5")
      await ui.waitForFrame((frame) => /ListenBrainz +On/.test(frame))
      ui.mockInput.pressKey("l")
      await waitForUpdate(ui, /ListenBrainz +Off/)
      expect((await loadMusicCore()).discovery.settings.listenBrainz).toBe(false)
      ui.mockInput.pressKey("l")
      await waitForUpdate(ui, /ListenBrainz +On/)
      expect(ui.captureCharFrame()).not.toContain("Enable · ListenBrainz")
      expect((await loadMusicCore()).discovery.settings.listenBrainz).toBe(true)
    })
  } finally {
    requests.mockRestore()
  }
})

test.skipIf(process.platform === "win32")("Model card downloads and checks its own model without changing the active mode", async () => {
  await withCleanConfig(async (directory) => {
    const interpreter = join(directory, "fixture-analyzer")
    const cache = join(directory, "weights")
    await copyFile(new URL("../test-support/analyzer.mjs", import.meta.url), interpreter)
    await chmod(interpreter, 0o700)
    const core = await (await loadMusicCore()).configure({ listenBrainz: false, python: interpreter, modelCache: cache })
    await using ui = await testRender(() => <App core={core} />, { width: 136, height: 48, useMouse: true })
    ui.mockInput.pressKey("4")
    await waitForUpdate(ui, "CLAP")
    ui.mockInput.pressEscape()
    await waitForUpdate(ui, "Check model")
    await clickText(ui, "↓")
    await waitForProviderIndicator(ui, "CLAP", colors.success)
    expect(await readFile(join(cache, "clap"), "utf8")).toBe("")
    expect((await loadMusicCore()).discovery.settings.model).toBe("metadata")

    await clickText(ui, "Check model")
    await waitForProviderIndicator(ui, "CLAP", colors.success)
    expect((await loadMusicCore()).discovery.settings.model).toBe("metadata")
    await clickText(ui, "Use Mode")
    await waitForUpdate(ui, "Mode: CLAP")
    expect((await loadMusicCore()).discovery.settings.model).toBe("clap")
  })
})

test.skipIf(process.platform === "win32")("model setup works without a catalog and takes effect after adding audio", async () => {
  await withCleanConfig(async (directory) => {
    const core = await loadMusicCore()
    const interpreter = join(directory, "fixture-analyzer")
    const cache = join(directory, "weights")
    await copyFile(new URL("../test-support/analyzer.mjs", import.meta.url), interpreter)
    await chmod(interpreter, 0o700)

    await using ui = await testRender(() => <App core={core} />, { width: 194, height: 48, useMouse: true })
    await waitForUpdate(ui, "Catalog metadata")
    await clickText(ui, "Depth: Balance")
    await waitForUpdate(ui, "✓ Balance")
    ui.mockInput.pressArrow("down")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Depth: Deep")
    await clickText(ui, "Audio runtime")
    await ui.waitForFrame((frame) => frame.includes("Save runtime"))
    await ui.mockInput.typeText(interpreter)
    ui.mockInput.pressTab()
    await ui.mockInput.typeText(cache)
    for (let index = 0; index < 4; index++) ui.mockInput.pressTab()
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, /^(?![\s\S]*Cancel)/)

    ui.mockInput.pressKey("4")
    await waitForUpdate(ui, "▸ Models & Modes")
    ui.mockInput.pressEscape()
    await waitForUpdate(ui, "Check model")
    const card = ui.renderer.root.findDescendantById("model-music-clap")!
    const lines = ui.captureCharFrame().split("\n")
    const downloadRow = lines.findIndex((line, index) => index > card.y && index < card.y + card.height && line.slice(card.x, card.x + card.width).includes("↓"))
    await ui.mockMouse.click(lines[downloadRow].indexOf("↓", card.x), downloadRow)
    await waitForProviderIndicator(ui, "Music-CLAP", colors.success)
    const selectRow = lines.findIndex((line, index) => index > card.y && index < card.y + card.height && line.slice(card.x, card.x + card.width).includes("Use Mode"))
    await ui.mockMouse.click(lines[selectRow].indexOf("Use Mode", card.x), selectRow)
    await waitForUpdate(ui, "Mode: Music-CLAP")

    const reopened = await loadMusicCore()
    expect(reopened.catalog).toBe("missing")
    expect(reopened.discovery.settings).toMatchObject({ model: "music-clap", depth: "deep", python: interpreter, modelCache: cache })

    const audio = join(directory, "local.wav")
    await Bun.write(audio, "Test audio bytes")
    const offlineCore = await reopened.configure({ listenBrainz: false })
    const connected = await offlineCore.addTrack({ title: "Night Field", artist: "Aster", file: audio })

    try {
      const search = await connected.search({ text: "ambient" })
      expect(search.model).toBe("music-clap")
      expect(search.stats.analyzedCount).toBe(1)
      expect(search.results[0]).toMatchObject({ title: "Night Field", matchType: "audio" })
    } finally {
      await connected.close()
    }
  })
})
