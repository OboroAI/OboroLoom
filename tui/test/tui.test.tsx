import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { testRender } from "@opentui/solid"
import { loadMusicCore, type Track } from "../src/core"
import { App } from "../src/tui"

const firstTrack = { id: "1", title: "Evening Radial", artist: "Aster", genre: "ambient", duration: 200 }
const secondTrack = { id: "2", title: "Glass Skylight", artist: "Quarry", genre: "jazz" }

async function withCatalog(entries: Track[], run: (path: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "oboro-tui-"))
  try {
    const path = join(directory, "catalog.json")
    await Bun.write(path, JSON.stringify(entries))
    await run(path)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

test("keyboard search uses Music Core and keeps typed shortcuts in the input", async () => {
  await withCatalog([firstTrack, secondTrack], async (path) => {
    const core = await loadMusicCore(path)
    await using ui = await testRender(() => <App core={core} />, { width: 100, height: 20 })
    await ui.waitForFrame((frame) => frame.includes("Search by title"))
    ui.mockInput.pressKey("/")
    await ui.mockInput.typeText("quarry")
    ui.mockInput.pressEnter()
    let frame = await ui.waitForFrame((frame) => frame.includes("1 match"))
    expect(frame).toContain("Glass Skylight")
    expect(frame).not.toContain("Evening Radial")

    ui.mockInput.pressTab()
    frame = await ui.waitForFrame((frame) => frame.includes("2 tracks"))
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

test("mouse navigation and the track list work in narrow and resized terminal windows", async () => {
  const tracks = Array.from({ length: 24 }, (_, index) => ({
    id: String(index), title: `Archive ${String(index).padStart(2, "0")}`, artist: "Field Station", genre: "Ambient",
  }))
  await withCatalog(tracks, async (path) => {
    const core = await loadMusicCore(path)
    await using ui = await testRender(() => <App core={core} />, { width: 100, height: 16, useMouse: true })
    const start = await ui.waitForFrame((frame) => frame.includes("Library"))
    await ui.mockMouse.click(start.split("\n")[1].indexOf("Library") + 1, 1)
    await ui.waitForFrame((frame) => frame.includes("24 tracks") && frame.includes("Archive 07"))

    ui.resize(36, 12)
    const compact = await ui.waitForFrame((frame) => !frame.includes("TRACK DETAILS") && frame.includes("Archive 00"))
    const row = compact.split("\n").findIndex((line) => line.includes("Archive 01"))
    expect(row).toBeGreaterThan(0)
    await ui.mockMouse.click(5, row)
    await ui.waitForFrame((frame) => frame.includes("Archive 01") && frame.includes("Genre"))
    ui.mockInput.pressEscape()
    // A bare Escape is disambiguated from the start of an escape sequence.
    await Bun.sleep(100)
    await ui.waitForFrame((frame) => frame.includes("24 tracks"))
    await ui.mockMouse.scroll(5, row, "down")
    await ui.mockMouse.scroll(5, row, "down")
    await ui.waitForFrame((frame) => frame.includes("Archive 07") && !frame.includes("Archive 00"))
    ui.mockInput.pressKey("6")
    await ui.waitForFrame((frame) => frame.includes("Catalog") && frame.includes("catalog.json"))
  })
})
