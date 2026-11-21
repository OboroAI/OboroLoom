import { expect, test } from "bun:test"
import { join } from "node:path"
import { testRender } from "@opentui/solid"
import { loadMusicCore } from "../src/core"
import { App } from "../src/tui"
import { withCleanConfig } from "../test-support/app"

test("Memory scrolls the selected entry into view and keeps mouse and keyboard actions in sync", async () => {
  await withCleanConfig(async () => {
    const core = await loadMusicCore()
    const track = { id: "tide", title: "Tide", artist: "Oboro" }
    for (let i = 0; i < 18; i++) {
      await core.history.recordSearch({ id: String(i), request: { text: `Saved query ${i}` }, results: [track] })
    }
    await core.history.rate({ searchId: "0", trackId: track.id, rating: "like" })

    await using ui = await testRender(() => <App core={core} />, { width: 42, height: 12, useMouse: true })
    ui.mockInput.pressKey("3")
    const list = await ui.waitForFrame(frame => frame.includes("Saved query 16"))
    const lines = list.split("\n")
    const y = lines.findIndex(line => line.includes("Saved query 16"))
    await ui.mockMouse.click(lines[y].indexOf("Saved query 16"), y)
    await ui.waitForFrame(frame => frame.includes("› Saved query 16"))

    ui.mockInput.pressKey("END")
    const last = await ui.waitForFrame(frame => frame.includes("› Tide") && frame.includes("d Remove"))
    expect(last).not.toContain("Saved query 17")
    ui.mockInput.pressKey("d")
    await ui.waitForFrame(frame => frame.includes("› Saved query 0") && !frame.includes("d Remove"))
    expect(await core.history.likes()).toHaveLength(0)
    ui.mockInput.pressKey("HOME")
    await ui.waitForFrame(frame => frame.includes("› Saved query 17"))
  })
})

test("smart queue selects and plays an individual recording from Memory", async () => {
  await withCleanConfig(async directory => {
    const tracks = [
      { id: "lp1", title: "First pressing", artist: "Archive", hasAudio: true },
      { id: "lp2", title: "Side B", artist: "Archive", hasAudio: true },
    ]
    const path = join(directory, "catalog.json")
    await Bun.write(path, JSON.stringify(tracks))
    const core = await loadMusicCore(path)
    core.queue = async () => tracks.map(track => ({ track, source: "similar", reason: "artist" }))
    const played: string[] = []
    core.play = async track => {
      played.push(track.id)
      return track.title
    }

    await using ui = await testRender(() => <App core={core} />, { width: 54, height: 15 })
    ui.mockInput.pressKey("2")
    await ui.waitForFrame(frame => frame.includes("First pressing"))
    ui.mockInput.pressKey("y")
    await ui.waitForFrame(frame => frame.includes("Smart queue") && frame.includes("› First pressing"))
    ui.mockInput.pressArrow("down")
    await ui.waitForFrame(frame => frame.includes("› Side B"))
    ui.mockInput.pressEnter()
    await ui.flush()
    expect(played).toEqual(["lp2"])
    ui.mockInput.pressKey("y")
    await ui.flush()
    expect(played).toEqual(["lp2", "lp1", "lp2"])
  })
})
