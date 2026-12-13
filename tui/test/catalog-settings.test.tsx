import { afterEach, beforeEach, expect, spyOn, test } from "bun:test"
import { join } from "node:path"
import { testRender } from "@opentui/solid"
import { defaultDiscoverySettings } from "../src/constants/discovery"
import { navigationLayout } from "../src/constants/navigation"
import { loadMusicCore } from "../src/core"
import { saveDiscoverySettings } from "../src/discovery-settings"
import { App } from "../src/tui"
import { waitForUpdate, withCleanConfig } from "../test-support/app"

let requests: ReturnType<typeof spyOn<typeof globalThis, "fetch">>

beforeEach(() => {
  requests = spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (input: Parameters<typeof fetch>[0]) => {
    expect(new URL(String(input)).hostname).toBe("api.listenbrainz.org")
    return Response.json([])
  }, { preconnect: fetch.preconnect }))
})
afterEach(() => requests.mockRestore())

test("first run exposes every tab and can create a local catalog from Library", async () => {
  await withCleanConfig(async (directory) => {
    const core = await loadMusicCore()
    expect(core.catalog).toBe("missing")

    await using ui = await testRender(() => <App core={core} />, { width: 136, height: 18 })
    const discovery = await ui.waitForFrame((frame) => frame.includes("ListenBrainz") && /Genre +ambient +jazz/.test(frame))
    expect(discovery).toContain("Oboro Loom")
    expect(discovery).not.toContain("File missing")
    expect(discovery).not.toContain("Connect catalog")
    expect(discovery).toContain("▸ Discovery")
    expect(discovery).toContain("Library")
    expect(discovery).toContain("Memory")

    ui.mockInput.pressKey("3")
    await ui.waitForFrame((frame) => frame.includes("Saved searches"))
    ui.mockInput.pressKey("4")
    await ui.waitForFrame((frame) => frame.includes("Mode: Catalog metadata"))
    ui.mockInput.pressKey("5")
    await waitForUpdate(ui, /Local tracks +Catalog +●/)
    const providers = await ui.waitForFrame((frame) => /ListenBrainz +On/.test(frame) && /Local tracks +Catalog/.test(frame))
    expect(providers.split("\n")[0]).toContain("Providers")
    expect(providers).toContain("▸ Providers")
    expect(providers).not.toContain("No catalog yet")
    expect(providers).not.toMatch(/No login|Catalog settings/)

    ui.mockInput.pressKey("6")
    await ui.waitForFrame((frame) => frame.includes("Catalog · No catalog yet")
      && frame.includes("Connect catalog") && frame.includes("Add track"))
    ui.mockInput.pressKey("2")
    const library = await ui.waitForFrame((frame) => frame.includes("Filter library") && frame.includes("No tracks yet."))
    expect(library).not.toContain("No catalog yet")

    ui.mockInput.pressKey("a")
    await ui.waitForFrame((frame) => frame.includes("Save track"))
    ui.mockInput.pressEnter()
    await ui.waitForFrame((frame) => frame.includes("Enter a track title."))
    expect(await Bun.file(core.path).exists()).toBe(false)

    await ui.mockInput.typeText("First Recording")
    ui.mockInput.pressEnter()
    await ui.waitForFrame((frame) => frame.includes("Enter an artist."))
    await ui.mockInput.typeText("Signal Quartet")

    ui.resize(27, 8)
    ui.mockInput.pressTab()
    ui.mockInput.pressTab()
    await ui.waitForFrame((frame) => frame.includes("Genre") && frame.includes("Optional"))

    await ui.mockInput.typeText("Jazz")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "1 track")
    ui.resize(100, 18)
    await ui.waitForFrame((frame) => frame.includes("1 track") && frame.includes("First Recording"))

    const saved = await Bun.file(join(directory, "oboro-loom", "catalog.json")).json()
    expect(saved).toMatchObject([{ title: "First Recording", artist: "Signal Quartet", genre: "Jazz" }])

    const reopened = await loadMusicCore()
    expect(reopened.library).toHaveLength(1)
    expect((await reopened.filter("jazz", new AbortController().signal))[0]?.title).toBe("First Recording")
  })
})

test("offline Discovery shows a direct catalog action and keeps setup links out of the search area", async () => {
  await withCleanConfig(async () => {
    await saveDiscoverySettings({ ...defaultDiscoverySettings, listenBrainz: false })
    const core = await loadMusicCore()
    await using ui = await testRender(() => <App core={core} />, { width: 150, height: 24, useMouse: true })
    const frame = await ui.waitForFrame(frame => frame.includes("Connect catalog"))
    const body = frame.split("\n").slice(3, -2).map(line => line.slice(navigationLayout.panelWidth)).join("\n")
    expect(body).toContain("Search tracks")
    expect(body).toMatch(/Title, artist, album or genre +Search +Options/)
    expect(body).not.toMatch(/Русский|Language|Settings|Providers|Track details/)
    expect(body).toContain("No catalog yet.")

    ui.resize(22, 8)
    const narrow = await ui.waitForFrame(frame => frame.includes("Connect catalog") && !frame.includes("Search tracks"))
    const rows = narrow.split("\n")
    const row = rows.findIndex(line => line.includes("Connect catalog"))
    await ui.mockMouse.click(rows[row].indexOf("Connect catalog"), row)
    await ui.waitForFrame(frame => frame.includes("JSON path"))
  })
})

test("Settings validates catalog paths and remembers a connected catalog across launches", async () => {
  await withCleanConfig(async (directory) => {
    const core = await loadMusicCore()
    const catalog = join(directory, "My Collection.json")
    await Bun.write(catalog, JSON.stringify([{ id: "original", title: "Moon", artist: "Vega", file: "moon.flac" }]))

    await using ui = await testRender(() => <App core={core} />, { width: 42, height: 12, useMouse: true })
    ui.mockInput.pressKey("6")
    const settings = await ui.waitForFrame((frame) => frame.includes("Connect catalog"))
    expect(settings).not.toMatch(/\s[crad] (?:Connect|Reload|Add|Use)/)
    const row = settings.split("\n").findIndex((line) => line.includes("Connect catalog"))
    const column = settings.split("\n")[row].indexOf("Connect catalog")

    await ui.mockMouse.click(column, row)
    await ui.waitForFrame((frame) => frame.includes("JSON path"))
    await ui.mockInput.typeText(join(directory, "missing.json"))
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Catalog JSON file was not found.")
    expect((await loadMusicCore()).catalog).toBe("missing")

    ui.mockInput.pressEscape()
    await Bun.sleep(100)
    await ui.waitForFrame((frame) => frame.includes("Connect catalog"))
    ui.mockInput.pressKey("c")
    await ui.waitForFrame((frame) => frame.includes("JSON path"))
    await ui.mockInput.typeText(catalog)
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Catalog · 1 track")

    const reopened = await loadMusicCore()
    expect(reopened.source).toBe("settings")
    expect(reopened.path).toBe(catalog)

    const updated = await reopened.addTrack({ title: "Dawn", artist: "Vega" })
    expect(updated.library.map(({ title }) => title)).toEqual(["Moon", "Dawn"])
    const entries = await Bun.file(catalog).json()
    expect(entries[0].file).toBe("moon.flac")

    ui.mockInput.pressKey("d")
    await waitForUpdate(ui, "Catalog · No catalog yet")
    expect((await loadMusicCore()).source).toBe("default")
    expect(await Bun.file(catalog).exists()).toBe(true)
  })
})
