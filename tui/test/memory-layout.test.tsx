import { expect, test } from "bun:test"
import { rgbToHex } from "@opentui/core"
import { testRender } from "@opentui/solid"
import { colors, layout } from "../src/constants/tui"
import { App } from "../src/tui"
import { waitForUpdate, withCleanConfig } from "../test-support/app"
import { clickText, navigationCore } from "../test-support/navigation"

test.each(["en", "ru"] as const)(
  "Memory shares the provider grid and stacks both empty lists in %s",
  async (language) => {
    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory, language)
      await using ui = await testRender(() => <App core={core} />, {
        width: 163,
        height: 41,
      })
      const card = (id: string) => ui.renderer.root.findDescendantById(id)!
      ui.mockInput.pressKey("5")
      await waitForUpdate(ui, "ListenBrainz")
      const { x, y, width } = card("listenbrainz")

      ui.mockInput.pressKey("3")
      await waitForUpdate(
        ui,
        language === "ru" ? "Понравилось" : "Liked tracks",
      )
      const searches = card("memory-searches")
      const likes = card("memory-likes")
      expect([searches.x, searches.y, searches.width]).toEqual([x, y, width])
      expect(likes.x).toBe(x + width + layout.providerGridGap)
      expect(likes.y).toBe(y)
      expect(likes.width).toBe(width)
      const titles = ui.captureCharFrame().split("\n")[y + 2]
      expect(titles).toMatch(
        language === "ru"
          ? /История запросов +0.*Понравилось +0/
          : /Saved searches +0.*Liked tracks +0/,
      )
      expect(card("memory-queue")).toBeUndefined()
      expect(card("memory-details")).toBeUndefined()

      for (const [columns, rows] of [
        [112, 14],
        [80, 24],
        [22, 8],
      ]) {
        ui.resize(columns, rows)
        await ui.flush()
        const first = card("memory-searches")
        const second = card("memory-likes")
        expect(first.x).toBe(second.x)
        expect(first.y + first.height).toBeLessThan(second.y)
        expect(first.x + first.width).toBeLessThan(columns)
      }
      expect(ui.captureCharFrame()).toContain(
        language === "ru" ? "Запросы" : "Searches",
      )
      ui.mockInput.pressKey("END")
      await waitForUpdate(ui, language === "ru" ? "Лайки" : "Likes")
    })
  },
)

test("Memory selection follows clicks, keyboard navigation and a change of columns", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    const track = core.library[0]
    for (let i = 0; i < 6; i++) {
      await core.history.recordSearch({
        id: `run-${i}`,
        request: { text: `ambient ${i}` },
        results: [track],
      })
    }
    await core.history.rate({
      searchId: "run-0",
      trackId: track.id,
      rating: "like",
    })
    const played: string[] = []
    core.play = async (item) => {
      played.push(item.id)
      return item.title
    }

    await using ui = await testRender(() => <App core={core} />, {
      width: 163,
      height: 32,
      useMouse: true,
    })
    ui.mockInput.pressKey("3")
    await waitForUpdate(ui, "Evening Signal")
    expect(ui.captureCharFrame()).toMatch(/ambient 0 +1 match/)
    expect(ui.captureCharFrame()).toMatch(
      /Play \/ link +Remove +Replay +Options/,
    )
    await clickText(ui, "ambient 0")
    ui.mockInput.pressArrow("down")
    await ui.flush()
    const playButton = ui
      .captureSpans()
      .lines.flatMap((line) => line.spans)
      .find((span) => span.text.includes("Play / link"))!
    expect(rgbToHex(playButton.bg).toLowerCase()).toBe(
      colors.accent.toLowerCase(),
    )

    ui.resize(22, 8)
    await waitForUpdate(ui, "Remove")
    ui.mockInput.pressKey("p")
    await ui.flush()
    expect(played).toEqual([track.id])
    ui.mockInput.pressKey("k")
    await waitForUpdate(ui, "ambient 0")
    expect(ui.captureCharFrame()).toContain("1 match")
    ui.mockInput.pressKey("j")
    await waitForUpdate(ui, "Remove")
    await clickText(ui, "Remove")
    ui.resize(163, 32)
    await waitForUpdate(ui, /Liked tracks +0/)
    expect(await core.history.likes()).toHaveLength(0)
    await clickText(ui, "ambient 1")
    ui.mockInput.pressKey("o")
    await waitForUpdate(ui, "Discovery options")
    expect(ui.captureCharFrame()).toContain("ambient 1")
  })
})

test("Memory keeps queue playback and track credits separate from saved searches", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    const track = { ...core.library[1], canPreview: true }
    core.queue = async () => [{ track, source: "Local", reason: "ambient" }]
    core.enrich = async () => ({
      artists: [{ name: "Quiet Lines", provider: "Local" }],
      links: [],
      releases: [],
      topTracks: [],
      similarArtists: [],
      warnings: [],
    })
    const played: string[] = []
    core.play = async (item) => {
      played.push(item.id)
      return item.title
    }
    await using ui = await testRender(() => <App core={core} />, {
      width: 163,
      height: 41,
      useMouse: true,
    })
    ui.mockInput.pressKey("2")
    await waitForUpdate(ui, "Evening Signal")
    ui.mockInput.pressKey("y")
    await waitForUpdate(ui, "open Memory")
    ui.mockInput.pressKey("e")
    await waitForUpdate(ui, "Artist · Quiet Lines · Local")
    const frame = ui.captureCharFrame()
    expect(frame).toMatch(/Smart queue +1/)
    expect(frame).toContain("Morning Signal · Local · ambient")
    expect(frame).toContain("Track details")
    await clickText(ui, "Play queue")
    await waitForUpdate(ui, "Queue finished.")
    expect(played).toEqual([track.id])
  })
})

test("Russian Memory keeps a selected favorite visible when it fills the viewport", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory, "ru")
    const track = core.library[0]
    await core.history.recordSearch({
      id: "evening",
      request: { text: "evening" },
      results: [track],
    })
    await core.history.rate({
      searchId: "evening",
      trackId: track.id,
      rating: "like",
    })
    core.play = async (item) => item.title

    await using ui = await testRender(() => <App core={core} />, {
      width: 163,
      height: 41,
      useMouse: true,
    })
    ui.mockInput.pressKey("3")
    await waitForUpdate(ui, "Слушать / ссылка")
    await clickText(ui, "Слушать / ссылка")
    ui.resize(22, 8)
    await waitForUpdate(ui, "Снять оценку")
    expect(ui.captureCharFrame()).toContain("Параметры")
    ui.mockInput.pressArrow("up")
    await waitForUpdate(ui, "Найдено: 1")
    expect(ui.captureCharFrame()).toContain("evening")
    ui.mockInput.pressArrow("down")
    await waitForUpdate(ui, "Снять оценку")
  })
})
