import { expect, test } from "bun:test"
import { join } from "node:path"
import { testRender } from "@opentui/solid"
import { connectDemo, loadMusicCore } from "../src/core"
import { buildRequest } from "../src/search-input"
import { App } from "../src/tui"
import type { SearchResponse } from "../src/types/core"
import { waitForUpdate, withCleanConfig } from "../test-support/app"
import { runTestCli } from "../test-support/cli"

test("options share fragment validation with the core and preserve a text description", () => {
  expect(buildRequest("", {track: "demo", start: "1:00", end: "65.5"}, 67).fragment).toEqual({ startSeconds:60, endSeconds:65.5 })
  expect(() => buildRequest("", {track: "demo", start: "1:00", end: "69"}, 67)).toThrow()
  expect(() => buildRequest("", {start: "2", end: "3"})).toThrow()
  expect(() => buildRequest("ambient", {track: "demo"})).toThrow()
  expect(buildRequest("музыка", { mood: "calm", instrument: "piano" }).text).toBe("музыка")
})

test("offline demo CLI persists the exact search and ratings across processes", async () => {
  await withCleanConfig(async (directory) => {
    const cli = (...args: string[]) => runTestCli(directory, ...args)

    await cli("configure", "--listenbrainz", "off")
    const demo = await cli("demo")
    expect(demo.tracks).toBe(3)
    expect((await cli("demo")).catalog).toBe(demo.catalog)
    const local = await cli("search", "ambient", "--hide-library")
    expect(local.results.length).toBeGreaterThan(0)
    expect(local.request.hideLibrary).toBe(false)
    const result = await cli("search", "--track", "demo:tide", "--depth", "fast")
    expect(result.results.length).toBeGreaterThan(0)
    const id = result.results[0].id
    await cli("rate", result.searchId, id, "like")
    const [favorite] = await cli("likes")
    expect(favorite.request).toMatchObject({referenceId:"demo:tide",depth:"fast",model:"metadata"})
    expect((await cli("replay", result.searchId)).request).toEqual(favorite.request)
    await cli("rate", result.searchId, id, "remove")
    expect(await cli("likes")).toEqual([])
    const groups = await cli("library", "--kind", "album")
    expect(groups[0]).toMatchObject({title:"Discovery Studies",count:3})
  })
})

test("starting a new search cancels the prior request and ignores a stale completion", async () => {
  await withCleanConfig(async () => {
    const loaded = await loadMusicCore()
    const core = await connectDemo((await loaded.configure({listenBrainz:false})).discovery)
    const latest = await core.search({text:"relay"})
    const old = Promise.withResolvers<SearchResponse>()
    const started = Promise.withResolvers<AbortSignal | undefined>()
    core.search = async input => {
      if (input.text !== "first") return latest
      started.resolve(input.signal)
      return old.promise
    }
    await using ui = await testRender(() => <App core={core} />, {width:90,height:18})
    await ui.waitForFrame(frame => frame.includes("Browse genres"))
    ui.mockInput.pressKey("/")
    await ui.mockInput.typeText("first")
    ui.mockInput.pressEnter()
    const signal = await started.promise
    ui.mockInput.pressKey("/")
    await ui.mockInput.typeText("later")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Relay")
    expect(signal?.aborted).toBe(true)
    old.resolve({...latest, results:[]})
    await ui.flush()
    expect(ui.captureCharFrame()).toContain("Relay")
    ui.mockInput.pressKey("r")
    await ui.waitForFrame(frame => frame.includes("Browse genres") && !frame.includes("Relay"))
  })
})

test.skipIf(process.platform === "win32")("Library fragment form submits the selected recording and distinct interval bytes", async () => {
  await withCleanConfig(async (directory) => {
    const { chmod, copyFile, readFile } = await import("node:fs/promises")
    const { createHash } = await import("node:crypto")
    const { dirname } = await import("node:path")
    const { makeFragment } = await import("../../src/audio.mjs")
    const interpreter = join(directory, "analyzer")
    await copyFile(new URL("../test-support/analyzer.mjs", import.meta.url), interpreter)
    await chmod(interpreter, 0o700)
    await Bun.write(join(directory, "weights", "clap"), "")
    const initial = await loadMusicCore()
    const configured = await initial.configure({ listenBrainz: false, model: "clap", python: interpreter, modelCache: join(directory, "weights") })
    const core = await connectDemo(configured.discovery)
    const log = join(directory, "audio-inputs")
    const before = process.env.OBORO_TEST_AUDIO_TRACE
    process.env.OBORO_TEST_AUDIO_TRACE = log
    try {
      await using ui = await testRender(() => <App core={core} />, { width: 100, height: 20 })
      ui.mockInput.pressKey("2")
      await ui.waitForFrame(frame => frame.includes("Tide") && frame.includes("f Fragment"))
      ui.mockInput.pressKey("f")
      await ui.waitForFrame(frame => frame.includes("0:12") && frame.includes("Discovery options"))
      ui.mockInput.pressTab()
      ui.mockInput.pressTab()
      await ui.mockInput.typeText("0")
      ui.mockInput.pressTab()
      await ui.mockInput.typeText("2")
      ui.mockInput.pressEnter()
      await waitForUpdate(ui, "demo:tide · 0–2s")
      const [first] = await core.history.list()
      expect(first.request).toMatchObject({ referenceId: "demo:tide", fragment: {startSeconds:0,endSeconds:2} })
      const track = await readFile(join(dirname(core.path), "tide.wav"))
      const second = {startSeconds:4,endSeconds:7}
      await core.search({referenceId:"demo:tide",fragment:second})
      const expected = await Promise.all([first.request.fragment!, second].map(async range =>
        createHash("sha256").update(await makeFragment(track, range, undefined)).digest("hex")))
      expect(expected[0]).not.toBe(expected[1])
      const calls = (await readFile(log, "utf8")).trim().split("\n")
      for (const hash of expected) expect(calls).toContain(hash)
    } finally {
      if (before === undefined) delete process.env.OBORO_TEST_AUDIO_TRACE
      else process.env.OBORO_TEST_AUDIO_TRACE = before
      await configured.close()
      await initial.close()
    }
  })
})

test("Russian onboarding connects the demo and opens reference search options", async () => {
  await withCleanConfig(async () => {
    const core = await loadMusicCore()
    await using ui = await testRender(() => <App core={core} />, {width:100,height:22,useMouse:true})
    const frame = await ui.waitForFrame(frame => frame.includes("Русский"))
    const click = async (frame: string, label: string) => {
      const lines = frame.split("\n")
      const row = lines.findIndex(line => line.includes(label))
      expect(row).toBeGreaterThanOrEqual(0)
      await ui.mockMouse.click(lines[row].indexOf(label) + 1, row)
    }
    await click(frame, "Русский")
    await waitForUpdate(ui, "Поиск треков")
    ui.mockInput.pressKey("6")
    await click(await ui.waitForFrame(frame => frame.includes("Каталог ·") && frame.includes("Демо-медиатека")), "Демо-медиатека")
    await waitForUpdate(ui, "Записей: 3")
    ui.mockInput.pressKey("2")
    await ui.waitForFrame(frame => frame.includes("Медиатека") && frame.includes("f Фрагмент"))
    ui.mockInput.pressKey("f")
    await ui.waitForFrame(frame => frame.includes("Параметры поиска") && frame.includes("Секунды или ММ:СС"))
    const persisted = await loadMusicCore()
    expect(persisted.discovery.settings.language).toBe("ru")
  })
})

test("genre picks run the selected library query by keyboard and mouse", async () => {
  await withCleanConfig(async () => {
    const initial = await loadMusicCore()
    const offline = await initial.configure({ listenBrainz: false })
    try {
      const core = await connectDemo(offline.discovery)
      await using ui = await testRender(() => <App core={core} />, { width: 80, height: 18, useMouse: true })
      await ui.waitForFrame(frame => frame.includes("Browse genres"))
      ui.mockInput.pressArrow("down")
      ui.mockInput.pressEnter()
      await waitForUpdate(ui, "Relay")
      expect((await core.history.list())[0].request.text).toBe("electronic")

      ui.mockInput.pressKey("r")
      const home = await ui.waitForFrame(frame => frame.includes("Browse genres"))
      const lines = home.split("\n")
      const row = lines.findIndex(line => line.includes("ambient"))
      expect(row).toBeGreaterThan(0)
      await ui.mockMouse.click(lines[row].indexOf("ambient"), row)
      await waitForUpdate(ui, "Tide")
      expect((await core.history.list())[0].request.text).toBe("ambient")
    } finally {
      await offline.close()
      await initial.close()
    }
  })
})
