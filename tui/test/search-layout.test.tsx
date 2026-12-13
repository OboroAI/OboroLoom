import { expect, test } from "bun:test"
import { rgbToHex } from "@opentui/core"
import { testRender } from "@opentui/solid"
import { colors, layout } from "../src/constants/tui"
import { App } from "../src/tui"
import { waitForUpdate, withCleanConfig } from "../test-support/app"
import { clickText, navigationCore } from "../test-support/navigation"

test.each(["en", "ru"] as const)(
  "Library fits its visible page between the controls and footer in %s",
  async (language) => {
    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory, language)
      core.library = Array.from({ length: 60 }, (_, index) => ({
        id: String(index),
        title: `Track ${String(index).padStart(2, "0")}`,
        artist: "Quiet Lines",
        album: "Night",
        genre: "ambient",
        duration: 183,
      }))
      await using ui = await testRender(() => <App core={core} />, {
        width: 163,
        height: 36,
      })
      const find = (id: string) => ui.renderer.root.findDescendantById(id)!
      ui.mockInput.pressKey("2")
      await waitForUpdate(ui, "Track 00")
      const panel = find("search-panel")
      const results = find("search-results")
      const details = find("track-details")
      expect(results.x).toBe(panel.x)
      expect(results.y).toBe(details.y)
      expect(details.x).toBe(results.x + results.width + layout.providerGridGap)
      expect(details.x + details.width).toBe(panel.x + panel.width)
      expect(ui.captureCharFrame()).toContain("3:03")
      const page = find("tracks").height
      expect(page).toBeGreaterThan(5)
      expect(page).toBeLessThan(results.height)
      ui.mockInput.pressKey("\u001B[6~")
      await waitForUpdate(ui, `▸ Track ${page}`)
      ui.mockInput.pressKey("\u001B[5~")
      await waitForUpdate(ui, "▸ Track 00")

      for (const [width, height] of [
        [112, 14],
        [111, 14],
        [112, 13],
        [100, 20],
        [92, 28],
        [80, 24],
        [48, 21],
        [38, 20],
        [36, 12],
        [22, 8],
        [163, 36],
      ]) {
        ui.resize(width, height)
        await ui.flush()
        const frame = ui.captureCharFrame()
        const list = find("tracks")
        const card = find("search-results")
        const footerY = frame
          .split("\n")
          .findIndex((line) => line.includes("○"))
        const bottom = card ? card.y + card.height - 1 : footerY
        expect(list.y + list.height).toBeLessThanOrEqual(bottom)
        expect(list.height).toBeGreaterThan(0)
        expect(frame).toContain("▸ Track 00")
        expect(frame).not.toMatch(/╰.*Track/)
        expect(frame).not.toMatch(/↵|\s[agisf] |\/ (?:Filter|Фильтр)/)
      }
    })
  },
)

test("Library changes category, shows group counts and keeps recording actions on tracks", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    await using ui = await testRender(() => <App core={core} />, {
      width: 154,
      height: 36,
      useMouse: true,
    })
    ui.mockInput.pressKey("2")
    await waitForUpdate(ui, "Tracks")
    await clickText(ui, "Tracks")
    await waitForUpdate(ui, "Artists")
    expect(ui.captureCharFrame()).toMatch(/▸ Quiet Lines +2 /)
    expect(ui.captureCharFrame()).not.toMatch(/Similar|Fragment|Play|Credits/)
    ui.mockInput.pressKey("g")
    await waitForUpdate(ui, "No albums")
    expect(ui.renderer.root.findDescendantById("tracks")).toBeUndefined()
    ui.mockInput.pressKey("g")
    await waitForUpdate(ui, "Evening Signal")
    ui.mockInput.pressArrow("down")
    await waitForUpdate(ui, "▸ Morning Signal")
    await clickText(ui, "Fragment")
    await waitForUpdate(ui, "Discovery options")
    expect(ui.captureCharFrame()).toContain("second")
  })
})

test.each(["en", "ru"] as const)(
  "Discovery shows the selected title, playback action and ratings without key hints in %s",
  async (language) => {
    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory, language)
      const played: string[] = []
      core.search = async () => ({
        results: [
          {
            id: "first",
            title: "Melancholia II",
            artist: "William Basinski",
            album: "Melancholia",
            duration: 411,
            url: "https://example.test/1",
          },
          {
            id: "second",
            title: "An Ending (Ascent) (Remastered 2019)",
            artist: "Brian Eno",
            duration: 265,
            canPreview: true,
          },
        ],
        searchId: "ambient",
        warnings: [],
        providers: [],
        stats: { candidateCount: 2, analyzedCount: 0, failedCount: 0 },
      })
      core.play = async (track, signal) => {
        played.push(track.id)
        if (track.url) return "Opened catalog link."
        return new Promise<string>((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason))
        })
      }
      await using ui = await testRender(() => <App core={core} />, {
        width: 163,
        height: 41,
        useMouse: true,
      })
      const panel = () => {
        const card = ui.renderer.root.findDescendantById("track-details")!
        return ui
          .captureCharFrame()
          .split("\n")
          .slice(card.y, card.y + card.height)
          .map((line) => line.slice(card.x, card.x + card.width))
          .join("\n")
      }
      const english = language === "en"
      const ratings = english
        ? /Like +Dislike +Known/
        : /Нравится +Не нравится +Знаю/
      ui.mockInput.pressKey("/")
      await ui.mockInput.typeText("ambient")
      ui.mockInput.pressEnter()
      await waitForUpdate(ui, "Melancholia II")
      expect(panel()).toMatch(/Melancholia II +6:51.*\n.*William Basinski/)
      expect(panel()).toMatch(
        english ? /Open link +Credits/ : /Открыть ссылку +Авторы/,
      )
      expect(panel()).toMatch(ratings)
      expect(ui.captureCharFrame()).not.toMatch(
        /↵|\/ ambient|Track details|Сведения о записи|\s[ropeldn] /,
      )

      await clickText(ui, english ? "Open link" : "Открыть ссылку")
      ui.mockInput.pressArrow("down")
      await waitForUpdate(ui, english ? "Play" : "Слушать")
      ui.mockInput.pressKey("p")
      await waitForUpdate(
        ui,
        english ? "Playing · An Ending" : "Сейчас играет · An Ending",
      )
      expect(played).toEqual(["first", "second"])
      expect(ui.captureCharFrame()).not.toContain("Esc")
      await clickText(ui, english ? "Cancel" : "Отмена")
      await waitForUpdate(ui, english ? "Cancelled" : "Отменено")
      ui.resize(92, 30)
      await ui.flush()
      expect(panel()).toContain("Remastered 2019)")
      expect(panel()).toMatch(ratings)
    })
  },
)

test("Discovery keeps focus, replays a recent search and rates the selected result", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    await using ui = await testRender(() => <App core={core} />, {
      width: 154,
      height: 36,
      useMouse: true,
    })
    await waitForUpdate(ui, "Local tracks")
    await clickText(ui, "Title, artist")
    await ui.mockInput.typeText("morning")
    await ui.flush()
    const field = ui
      .captureSpans()
      .lines.flatMap((line) => line.spans)
      .find((span) => span.text.includes("morning"))!
    expect(rgbToHex(field.bg).toLowerCase()).toBe(
      colors.fieldFocus.toLowerCase(),
    )
    await clickText(ui, "Search   Options")
    await waitForUpdate(ui, "Morning Signal")
    await clickText(ui, "Like")
    await waitForUpdate(ui, "Liked")
    expect(ui.captureCharFrame()).toContain("1 match")
    expect((await core.history.likes())[0].trackId).toBe("second")
    await clickText(ui, "Reset")
    await waitForUpdate(ui, "Recent searches")
    ui.mockInput.pressKey("/")
    await ui.mockInput.typeText("evening")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Evening Signal")
    ui.mockInput.pressKey("r")
    await waitForUpdate(ui, /evening +1 match/)
    ui.mockInput.pressArrow("down")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Morning Signal")
    expect(ui.captureCharFrame()).not.toContain("Evening Signal")
    ui.mockInput.pressKey("r")
    await waitForUpdate(ui, /morning +1 match/)
    expect(ui.captureCharFrame().match(/morning +1 match/g)).toHaveLength(1)
  })
})

test("Discovery keeps the query across resize, cancellation and an empty result", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory, "ru")
    core.search = ({ signal }) =>
      new Promise((_, reject) => {
        signal?.addEventListener("abort", () => reject(signal.reason))
      })
    await using ui = await testRender(() => <App core={core} />, {
      width: 140,
      height: 32,
      useMouse: true,
    })
    await waitForUpdate(ui, "Локальные треки")
    ui.mockInput.pressKey("/")
    await ui.mockInput.typeText("un")
    ui.resize(22, 8)
    await ui.flush()
    await ui.mockInput.typeText("known")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Идёт поиск…")
    expect(ui.captureCharFrame()).toContain("unknown")
    ui.resize(140, 32)
    await clickText(ui, "Отмена")
    await waitForUpdate(ui, "Отменено")
    core.search = async () => ({
      results: [],
      warnings: [],
      providers: [],
      stats: { candidateCount: 0, analyzedCount: 0, failedCount: 0 },
    })
    await clickText(ui, "Найти")
    await waitForUpdate(ui, "Ничего не найдено")
    expect(ui.captureCharFrame()).toContain("unknown")
    expect(ui.renderer.root.findDescendantById("track-details")).toBeUndefined()
    await clickText(ui, "Сброс")
    await waitForUpdate(ui, "Локальные треки")
    expect(ui.captureCharFrame()).not.toContain("unknown")
  })
})
