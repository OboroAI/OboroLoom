import { expect, spyOn, test } from "bun:test"
import { rgbToHex } from "@opentui/core"
import { testRender } from "@opentui/solid"
import * as audio from "../src/audio-setup"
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
      await clickText(ui, "Mode · Catalog metadata")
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
      await waitForUpdate(ui, "Mode · CLAP")
      expect(ui.captureCharFrame()).not.toContain("Select Mode")
      const reloaded = await loadMusicCore(core.path)
      expect(reloaded.discovery.settings.model).toBe("clap")
      await reloaded.close()

      await clickText(ui, "Mode · CLAP")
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
