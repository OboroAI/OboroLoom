import { expect, spyOn, test } from "bun:test"
import { rgbToHex } from "@opentui/core"
import { testRender } from "@opentui/solid"
import * as audio from "../src/audio-setup"
import { modelCards } from "../src/constants/models"
import { searchDepthChoices } from "../src/constants/discovery"
import { SEARCH_DEPTHS } from "../../src/constants/search.mjs"
import { translate } from "../src/language"
import { colors } from "../src/constants/tui"
import { loadMusicCore } from "../src/core"
import { App } from "../src/tui"
import { clickText, navigationCore } from "../test-support/navigation"
import { waitForUpdate, withCleanConfig } from "../test-support/app"

test("Mode picker disables missing models, isolates keys and saves an available selection", async () => {
  const verify = spyOn(audio, "verifyLocalAnalyzer").mockRejectedValue(
    new Error("Missing"),
  )
  try {
    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory)
      await core.modelAvailability.update("clap", {
        available: true,
        downloaded: true,
      })
      await using ui = await testRender(() => <App core={core} />, {
        width: 136,
        height: 36,
        useMouse: true,
      })
      await clickText(ui, "Mode: Catalog metadata")
      await waitForUpdate(ui, "Select Mode")
      await clickText(ui, "Music-CLAP")
      expect(ui.captureCharFrame()).toContain("Select Mode")
      const unavailable = ui
        .captureSpans()
        .lines.flatMap((line) => line.spans)
        .find((span) => span.text.includes("Music-CLAP"))!
      expect(rgbToHex(unavailable.fg).toLowerCase()).toBe(
        colors.muted.toLowerCase(),
      )
      ui.mockInput.pressKey("5")
      ui.mockInput.pressKey("[")
      await ui.flush()
      expect(ui.captureCharFrame().split("\n")[0]).toContain("Discovery")
      ui.mockInput.pressArrow("down")
      ui.mockInput.pressEnter()
      await waitForUpdate(ui, "Mode: CLAP")
      expect(ui.captureCharFrame()).not.toContain("Select Mode")
      const reloaded = await loadMusicCore(core.path)
      expect(reloaded.discovery.settings.model).toBe("clap")
      await reloaded.close()

      await clickText(ui, "Mode: CLAP")
      await waitForUpdate(ui, "✓ CLAP")
      ui.mockInput.pressEscape()
      await waitForUpdate(ui, /^(?![\s\S]*Select Mode)/)
      expect(ui.captureCharFrame()).not.toContain("Select Mode")
    })
  } finally {
    verify.mockRestore()
  }
})

test.each(["en", "ru"] as const)(
  "Mode picker fits small terminals and keeps Close reachable in %s",
  async (language) => {
    const verify = spyOn(audio, "verifyLocalAnalyzer").mockRejectedValue(
      new Error("Missing"),
    )
    try {
      await withCleanConfig(async (directory) => {
        const core = await navigationCore(directory, language)
        await using ui = await testRender(() => <App core={core} />, {
          width: 136,
          height: 36,
          useMouse: true,
        })
        await ui.flush()
        const trigger =
          ui.renderer.root.findDescendantById("mode-picker-button")!
        await ui.mockMouse.click(trigger.x + 1, trigger.y)
        await waitForUpdate(
          ui,
          language === "ru" ? "Выбрать режим" : "Select Mode",
        )
        for (const [width, height] of [
          [80, 24],
          [48, 18],
          [32, 12],
          [22, 8],
        ]) {
          ui.resize(width, height)
          await ui.flush()
          const lines = ui.captureCharFrame().trimEnd().split("\n")
          expect(lines.length).toBeLessThanOrEqual(height)
          expect(lines.every((line) => Array.from(line).length <= width)).toBe(
            true,
          )
          expect(ui.captureCharFrame()).toContain(
            language === "ru" ? "Закрыть" : "Close",
          )
          expect(lines.at(-1)).toContain(language === "ru" ? "Справка" : "Help")
          expect(lines.at(-1)).toContain(language === "ru" ? "Выход" : "Quit")
        }
        ui.mockInput.pressTab()
        ui.mockInput.pressEnter()
        await ui.waitForFrame(
          (frame) =>
            !frame.includes(
              language === "ru" ? "Выбрать режим" : "Select Mode",
            ),
        )
        expect(ui.captureCharFrame()).not.toContain(
          language === "ru" ? "Выбрать режим" : "Select Mode",
        )
      })
    } finally {
      verify.mockRestore()
    }
  },
)

test.each(["en", "ru"] as const)(
  "Both pickers explain every option in %s and size the list to its content",
  async (language) => {
    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory, language)
      await using ui = await testRender(() => <App core={core} />, {
        width: 136,
        height: 54,
        useMouse: true,
      })
      const t = (text: string) => translate(text, language)
      for (const [trigger, choices] of [
        [t("Mode"), modelCards],
        [t("Depth"), searchDepthChoices],
      ] as const) {
        await clickText(ui, trigger + ":")
        await waitForUpdate(
          ui,
          t(choices[0].description).split(" ").slice(0, 3).join(" "),
        )
        const lines = ui.captureCharFrame().split("\n")
        for (const { id, description, title } of choices) {
          const row = ui.renderer.root.findDescendantById(
            `choice-option-${id}`,
          )!
          const rowLines = lines
            .slice(row.y, row.y + row.height)
            .map((line) => [...line].slice(row.x, row.x + row.width).join(""))
          expect(rowLines[0].trim()).toBe("")
          expect(rowLines.at(-1)!.trim()).toBe("")
          expect(rowLines[1].slice(4).startsWith(t(title))).toBe(true)
          expect(
            rowLines[2].startsWith("    " + t(description).split(" ")[0]),
          ).toBe(true)
          const body = rowLines
            .slice(2, -1)
            .map((line) => line.trim())
            .join(" ")
          expect(body).toBe(t(description))
          if (language === "ru") expect(body).not.toBe(description)
        }

        const last = ui.renderer.root.findDescendantById(
          `choice-option-${choices.at(-1)!.id}`,
        )!
        const closeRow = lines.findIndex((line) => line.includes(t("Close")))
        expect(closeRow).toBe(last.y + last.height + 1)
        ui.mockInput.pressEscape()
        await waitForUpdate(
          ui,
          /^(?![\s\S]*(?:Select Mode|Select Depth|Выбрать режим|Выбрать глубину))/,
        )
      }

      for (const { id, description } of searchDepthChoices) {
        const { candidates, results } = SEARCH_DEPTHS[id]
        expect(t(description).match(/\d+/g)).toEqual([
          String(candidates),
          String(results),
        ])
      }
    })
  },
)

test("Arrow keys reveal unavailable modes and Tab moves on to an available action", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    await using ui = await testRender(() => <App core={core} />, {
      width: 80,
      height: 18,
      useMouse: true,
    })
    // At this width the footer truncates the mode title, so click by id.
    await ui.flush()
    const trigger = ui.renderer.root.findDescendantById("mode-picker-button")!
    await ui.mockMouse.click(trigger.x + 1, trigger.y)
    await waitForUpdate(ui, "Select Mode")
    for (let index = 1; index < modelCards.length; index++) {
      ui.mockInput.pressArrow("down")
      await ui.flush()
    }
    await waitForUpdate(ui, "CLAP + MERT · Unavailable")
    expect(ui.captureCharFrame()).toContain("Pick a track or clip.")
    ui.mockInput.pressEnter()
    await ui.flush()
    expect(ui.captureCharFrame()).toContain("Select Mode")
    ui.mockInput.pressTab()
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, /^(?![\s\S]*Select Mode)/)
  })
})

test("Depth picker shows the current choice, isolates navigation and supports cancelling or selecting", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    await using ui = await testRender(() => <App core={core} />, {
      width: 136,
      height: 36,
      useMouse: true,
    })

    await clickText(ui, "Depth: Balance")
    await waitForUpdate(ui, "✓ Balance")
    ui.mockInput.pressArrow("up")
    ui.mockInput.pressKey("5")
    await clickText(ui, "Settings")
    expect(ui.captureCharFrame().split("\n")[0]).toContain("Discovery")
    expect(ui.captureCharFrame()).toContain("✓ Balance")

    ui.mockInput.pressEscape()
    await waitForUpdate(ui, /^(?![\s\S]*Select Depth)/)
    await clickText(ui, "Depth: Balance")
    await clickText(ui, "Scan up to 72 tracks")
    await waitForUpdate(ui, "Depth: Fast")
    expect(ui.captureCharFrame()).not.toContain("Select Depth")

    ui.resize(22, 8)
    await clickText(ui, "Depth")
    await waitForUpdate(ui, "✓ Fast")
    expect(ui.captureCharFrame()).toContain("Close")
    ui.mockInput.pressTab({ shift: true })
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, /^(?![\s\S]*Select Depth)/)
  })
})
