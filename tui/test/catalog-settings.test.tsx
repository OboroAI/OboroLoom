import { expect, test } from "bun:test"
import { join } from "node:path"
import { testRender } from "@opentui/solid"
import { loadMusicCore } from "../src/core"
import { App } from "../src/tui"
import { waitForUpdate, withCleanConfig } from "../test-support/app"

test("first run exposes every tab and can create a local catalog from Library", async () => {
  await withCleanConfig(async (directory) => {
    const core = await loadMusicCore()
    expect(core.catalog).toBe("missing")

    await using ui = await testRender(() => <App core={core} />, { width: 100, height: 18 })
    const discovery = await ui.waitForFrame((frame) => frame.includes("ListenBrainz genres") && frame.includes("Ambient"))
    expect(discovery).toContain("oboro music")
    expect(discovery).not.toContain("File missing")
    expect(discovery.split("\n")[0]).toMatch(/1 Discovery +2 Library +3 Memory +4 Model +5 Providers +6 Settings/)

    ui.mockInput.pressKey("3")
    await ui.waitForFrame((frame) => frame.includes("No saved music yet"))
    ui.mockInput.pressKey("4")
    await ui.waitForFrame((frame) => frame.includes("● m Catalog metadata"))
    ui.mockInput.pressKey("5")
    const providers = await ui.waitForFrame((frame) => /ListenBrainz +l On/.test(frame) && /Local tracks +On/.test(frame))
    expect(providers).toContain("c Configuration")
    expect(providers).not.toMatch(/No catalog yet|No login|Catalog settings/)

    ui.mockInput.pressKey("6")
    await ui.waitForFrame((frame) => frame.includes("Catalog · Not connected")
      && frame.includes("c Connect") && frame.includes("a Add track"))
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
    const compactForm = await ui.waitForFrame((frame) => frame.includes("Genre") && frame.includes("Optional"))
    expect(compactForm).toContain("↵ Save track")

    await ui.mockInput.typeText("Jazz")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "1 track")
    ui.resize(100, 18)
    await ui.waitForFrame((frame) => frame.includes("1 track") && frame.includes("First Recording"))

    const saved = await Bun.file(join(directory, "oboro-music", "catalog.json")).json()
    expect(saved).toMatchObject([{ title: "First Recording", artist: "Signal Quartet", genre: "Jazz" }])

    const reopened = await loadMusicCore()
    expect(reopened.library).toHaveLength(1)
    expect((await reopened.filter("jazz", new AbortController().signal))[0]?.title).toBe("First Recording")
  })
})

test("Settings validates catalog paths and remembers a connected catalog across launches", async () => {
  await withCleanConfig(async (directory) => {
    const core = await loadMusicCore()
    const catalog = join(directory, "My Collection.json")
    await Bun.write(catalog, JSON.stringify([{ id: "original", title: "Moon", artist: "Vega", file: "moon.flac" }]))

    await using ui = await testRender(() => <App core={core} />, { width: 42, height: 12, useMouse: true })
    ui.mockInput.pressKey("6")
    const settings = await ui.waitForFrame((frame) => frame.includes("c Connect"))
    const row = settings.split("\n").findIndex((line) => line.includes("c Connect"))
    const column = settings.split("\n")[row].indexOf("c Connect")

    await ui.mockMouse.click(column, row)
    await ui.waitForFrame((frame) => frame.includes("JSON path"))
    await ui.mockInput.typeText(join(directory, "missing.json"))
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Catalog JSON file was not found.")
    expect((await loadMusicCore()).catalog).toBe("missing")

    ui.mockInput.pressEscape()
    await Bun.sleep(100)
    await ui.waitForFrame((frame) => frame.includes("c Connect"))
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
    await waitForUpdate(ui, "Catalog · Not connected")
    expect((await loadMusicCore()).source).toBe("default")
    expect(await Bun.file(catalog).exists()).toBe(true)
  })
})
