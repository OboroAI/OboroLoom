import { expect, test } from "bun:test"
import { join } from "node:path"
import { testRender } from "@opentui/solid"
import { defaultDiscoverySettings } from "../src/constants/discovery"
import { loadMusicCore } from "../src/core"
import { saveDiscoverySettings } from "../src/discovery-settings"
import { App } from "../src/tui"
import type { SearchResponse, Track } from "../src/types/core"
import { withCleanConfig } from "../test-support/app"
import { waitForProviderIndicator } from "../test-support/providers"
import { colors } from "../src/constants/tui"

const firstTrack = { id: "1", title: "Evening Radial", artist: "Aster", genre: "ambient", duration: 200 }
const secondTrack = { id: "2", title: "Glass Skylight", artist: "Quarry", genre: "jazz" }

async function withCatalog(entries: Track[], run: (path: string) => Promise<void>) {
  await withCleanConfig(async (directory) => {
    const path = join(directory, "catalog.json")
    await saveDiscoverySettings({ ...defaultDiscoverySettings, listenBrainz: false })
    await Bun.write(path, JSON.stringify(entries))
    await run(path)
  })
}

test("keyboard search uses Music Core and keeps typed shortcuts in the input", async () => {
  await withCatalog([firstTrack, secondTrack], async (path) => {
    const core = await loadMusicCore(path)
    await using ui = await testRender(() => <App core={core} />, { width: 100, height: 20 })
    const start = await ui.waitForFrame((frame) => frame.includes("Search tracks"))
    expect(ui.renderer.root.findDescendantById("track-details")).toBeUndefined()
    const searchColumn = start.split("\n").find(line => line.includes("Search   Options"))?.indexOf("Search   Options")
    expect(searchColumn).toBeGreaterThan(0)

    ui.mockInput.pressKey("/")
    await ui.mockInput.typeText("quarry")
    ui.mockInput.pressEnter()

    let frame = await ui.waitForFrame((frame) => frame.includes("1 match"))
    expect(frame).toContain("Glass Skylight")
    expect(frame).not.toContain("Evening Radial")
    expect(ui.renderer.root.findDescendantById("track-details")).toBeDefined()
    expect(frame.split("\n").find(line => line.includes("Search   Options"))?.indexOf("Search   Options")).toBe(searchColumn)

    ui.mockInput.pressTab()
    frame = await ui.waitForFrame((frame) => frame.includes("Filter library") && frame.includes("2 tracks"))
    expect(frame).toContain("Evening Radial")

    ui.mockInput.pressKey("/")
    await ui.mockInput.typeText("aster")
    ui.mockInput.pressEnter()
    frame = await ui.waitForFrame((frame) => frame.includes("1 match") && frame.includes("Evening Radial"))
    expect(frame).not.toContain("Glass Skylight")

    ui.mockInput.pressTab({ shift: true })
    frame = await ui.waitForFrame((frame) => frame.includes("Glass Skylight"))
    expect(frame).toContain("quarry")

    ui.mockInput.pressKey("?")
    await ui.waitForFrame((frame) => frame.includes("Keyboard shortcuts"))

    ui.mockInput.pressEscape()
    // A bare Escape is disambiguated from the start of an escape sequence.
    await Bun.sleep(100)
    await ui.waitForFrame((frame) => frame.includes("Glass Skylight"))
  })
})

test("switching tabs keeps the running search and shows its completed results on return", async () => {
  await withCatalog([secondTrack], async (path) => {
    const core = await loadMusicCore(path)
    const response = await core.search({ text: "quarry" })
    const pending = Promise.withResolvers<SearchResponse>()
    const started = Promise.withResolvers<AbortSignal | undefined>()
    core.search = ({ signal }) => {
      started.resolve(signal)

      return pending.promise
    }

    await using ui = await testRender(() => <App core={core} />, { width: 100, height: 20 })
    await ui.waitForFrame((frame) => frame.includes("Search tracks"))
    ui.mockInput.pressKey("/")
    await ui.mockInput.typeText("quarry")
    ui.mockInput.pressEnter()

    const signal = await started.promise
    await ui.waitForFrame((frame) => frame.includes("Searching…"))

    ui.mockInput.pressTab()
    await ui.waitForFrame((frame) => frame.includes("Filter library"))
    expect(signal?.aborted).toBe(false)

    pending.resolve(response)

    ui.mockInput.pressTab({ shift: true })
    const discovery = await ui.waitForFrame((frame) => frame.includes("Glass Skylight") && frame.includes("quarry"))
    expect(discovery).toContain("1 match")

    ui.mockInput.pressKey("3")
    await ui.waitForFrame((frame) => frame.includes("Saved searches") && frame.includes("quarry"))
  })
})

test("mouse navigation and the track list work in narrow and resized terminal windows", async () => {
  const tracks = Array.from({ length: 24 }, (_, index) => ({
    id: String(index), title: `Archive ${String(index).padStart(2, "0")}`, artist: "Field Station", genre: "Ambient",
  }))
  await withCatalog(tracks, async (path) => {
    const core = await loadMusicCore(path)
    await using ui = await testRender(() => <App core={core} />, { width: 100, height: 16, useMouse: true })
    await ui.flush()
    await ui.mockMouse.click(1, 0)
    const start = await ui.waitForFrame((frame) => frame.includes("Library"))
    const libraryRow = start.split("\n").findIndex(line => line.includes("Library"))

    await ui.mockMouse.click(start.split("\n")[libraryRow].indexOf("Library"), libraryRow)
    await ui.waitForFrame((frame) => frame.includes("24 tracks") && frame.includes("Archive 07"))

    ui.resize(36, 12)
    const compact = await ui.waitForFrame((frame) => !ui.renderer.root.findDescendantById("track-details") && frame.includes("Archive 00"))
    const row = compact.split("\n").findIndex((line) => line.includes("Archive 01"))
    expect(row).toBeGreaterThan(0)

    await ui.mockMouse.click(compact.split("\n")[row].indexOf("Archive 01"), row)
    await ui.waitForFrame((frame) => frame.includes("Archive 01") && frame.includes("Genre"))

    ui.mockInput.pressEscape()
    // A bare Escape is disambiguated from the start of an escape sequence.
    await Bun.sleep(100)
    await ui.waitForFrame((frame) => frame.includes("24 tracks"))

    await ui.mockMouse.scroll(10, row, "down")
    await ui.mockMouse.scroll(10, row, "down")
    await ui.waitForFrame((frame) => frame.includes("Archive 07") && !frame.includes("Archive 00"))

    ui.mockInput.pressKey("6")
    await ui.waitForFrame((frame) => frame.includes("Catalog") && frame.includes("Connect catalog"))
    ui.mockInput.pressKey("END")
    await ui.waitForFrame((frame) => frame.includes("catalog.json"))
  })
})

test("information tabs reflect completed Discovery searches and the configured catalog", async () => {
  await withCatalog([firstTrack, secondTrack], async (path) => {
    const core = await loadMusicCore(path)
    await using ui = await testRender(() => <App core={core} />, { width: 106, height: 18 })
    ui.mockInput.pressKey("3")
    await ui.waitForFrame((frame) => frame.includes("Run a search in Discovery"))

    ui.mockInput.pressKey("/")
    await ui.mockInput.typeText("quarry")
    ui.mockInput.pressEnter()
    await ui.waitForFrame((frame) => frame.includes("Glass Skylight") && frame.includes("1 match"))

    ui.mockInput.pressKey("3")
    await ui.waitForFrame((frame) => frame.includes("Saved searches") && /quarry +1 match/.test(frame))

    ui.mockInput.pressKey("4")
    await ui.waitForFrame((frame) => frame.startsWith(" »  Models & Modes"))
    ui.mockInput.pressKey("END")
    await ui.waitForFrame((frame) => frame.includes("Catalog metadata") && frame.includes("Last search · quarry")
      && frame.includes("1 candidate") && frame.includes("Audio analyzed · 0"))

    ui.mockInput.pressKey("5")
    await ui.waitForFrame((frame) => /Local tracks +Catalog/.test(frame) && frame.includes("Used in last search · Local tracks"))

    ui.mockInput.pressKey("6")
    await ui.waitForFrame((frame) => frame.includes(path) && frame.includes("Source · --catalog") && frame.includes("TUI ·"))

    ui.resize(27, 8)
    const compact = await ui.waitForFrame((frame) => frame.includes("Reload") && !frame.includes("TUI ·"))
    expect(compact.split("\n")[0]).toMatch(/» +Settings/)
    ui.mockInput.pressKey("END")
    await ui.waitForFrame((frame) => frame.includes("Source · --catalog") && frame.includes("TUI ·"))
  })
})

test("catalog reload propagates disk errors and replaces tracks and search statistics after recovery", async () => {
  await withCatalog([firstTrack], async (path) => {
    const core = await loadMusicCore(path)
    await using ui = await testRender(() => <App core={core} />, { width: 42, height: 18, useMouse: true })
    await ui.waitForFrame((frame) => frame.includes("Search tracks"))

    ui.mockInput.pressKey("/")
    await ui.mockInput.typeText("aster")
    ui.mockInput.pressEnter()
    await ui.waitForFrame((frame) => frame.includes("Evening Radial"))

    ui.mockInput.pressKey("6")
    await ui.waitForFrame((frame) => frame.includes("Catalog · 1 track"))

    await Bun.write(path, "{")
    ui.mockInput.pressKey("r")
    await ui.waitForFrame((frame) => frame.includes("invalid JSON"))

    ui.mockInput.pressKey("5")
    await ui.waitForFrame((frame) => /ListenBrainz +Off/.test(frame) && frame.includes("Enable"))
    ui.mockInput.pressArrow("down")
    await waitForProviderIndicator(ui, "Local tracks", colors.error)
    expect(ui.captureCharFrame()).not.toMatch(/invalid JSON|Check failed/)

    ui.mockInput.pressKey("2")
    const emptyLibrary = await ui.waitForFrame((frame) => frame.includes("Filter library") && frame.includes("No tracks yet."))
    expect(emptyLibrary).not.toContain("invalid JSON")

    ui.mockInput.pressKey("1")
    await ui.waitForFrame((frame) => frame.includes("invalid JSON"))

    await Bun.write(path, JSON.stringify([secondTrack]))
    ui.mockInput.pressKey("6")
    const settings = await ui.waitForFrame((frame) => frame.includes("Catalog · Load error") && frame.includes("Reload catalog"))
    const buttonRow = settings.split("\n").findIndex((line) => line.includes("Reload catalog"))
    const buttonColumn = settings.split("\n")[buttonRow].indexOf("Reload catalog")

    await ui.mockMouse.click(buttonColumn, buttonRow)
    await ui.waitForFrame((frame) => frame.includes("Catalog · 1 track"))

    ui.mockInput.pressKey("1")
    const discovery = await ui.waitForFrame((frame) => frame.includes("aster") && !frame.includes("1 match"))
    expect(discovery).not.toContain("Evening Radial")

    ui.mockInput.pressKey("2")
    const library = await ui.waitForFrame((frame) => frame.includes("Glass Skylight"))
    expect(library).not.toContain("Evening Radial")

    ui.mockInput.pressKey("4")
    await ui.waitForFrame((frame) => frame.startsWith(" »  Models & Modes") && !frame.includes("Last search"))
  })
})
