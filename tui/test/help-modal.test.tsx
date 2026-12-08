import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { App } from "../src/tui"
import { clickText, navigationCore } from "../test-support/navigation"
import { waitForUpdate, withCleanConfig } from "../test-support/app"

test("Help footer button opens the shortcuts modal, scrolls it and closes on Esc", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    await using ui = await testRender(() => <App core={core} />, {
      width: 136,
      height: 36,
      useMouse: true,
    })
    await clickText(ui, "Help")
    await waitForUpdate(ui, "Keyboard shortcuts")
    expect(ui.captureCharFrame()).toContain("Close")

    // "pagedown" как строка печатается посимвольно; PgDn приходит ANSI-последовательностью.
    ui.mockInput.pressKey("\u001B[6~")
    await ui.waitForFrame((frame) => frame.includes("q / Ctrl+C"))
    ui.mockInput.pressEscape()
    await waitForUpdate(ui, /^(?![\s\S]*Keyboard shortcuts)/)
  })
})

test.each(["en", "ru"] as const)(
  "help modal fits small terminals and keeps Close reachable in %s",
  async (language) => {
    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory, language)
      await using ui = await testRender(() => <App core={core} />, {
        width: 136,
        height: 36,
        useMouse: true,
      })
      await clickText(ui, language === "ru" ? "Справка" : "Help")
      await waitForUpdate(
        ui,
        language === "ru" ? "Клавиши управления" : "Keyboard shortcuts",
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
        expect(lines.at(-1)).toContain(language === "ru" ? "Выход" : "Quit")
      }

      ui.mockInput.pressEscape()
      await waitForUpdate(
        ui,
        language === "ru"
          ? /^(?![\s\S]*Клавиши управления)/
          : /^(?![\s\S]*Keyboard shortcuts)/,
      )
    })
  },
)
