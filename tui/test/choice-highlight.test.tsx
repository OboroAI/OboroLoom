import { expect, test } from "bun:test"
import { rgbToHex } from "@opentui/core"
import { testRender } from "@opentui/solid"
import { colors } from "../src/constants/tui"
import { App } from "../src/tui"
import { waitForUpdate, withCleanConfig } from "../test-support/app"
import { clickText, navigationCore } from "../test-support/navigation"

test.each([
  ["Mode: Catalog metadata", "clap", "Mode: CLAP"],
  ["Depth: Balance", "deep", "Depth: Deep"],
] as const)(
  "The full option highlights on hover and keyboard focus in %s",
  async (trigger, id, result) => {
    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory)
      if (id === "clap")
        await core.modelAvailability.update(id, {
          available: true,
          downloaded: true,
        })
      await using ui = await testRender(() => <App core={core} />, {
        width: 136,
        height: 48,
        useMouse: true,
      })
      await clickText(ui, trigger)

      const { x, y, height, width } = ui.renderer.root.findDescendantById(
        `choice-option-${id}`,
      )!
      const bottom = y + height - 1
      expect(height).toBeGreaterThan(2)

      function expectFill(color: string) {
        for (const line of ui.captureSpans().lines.slice(y, bottom + 1)) {
          const cells = line.spans.flatMap((span) =>
            Array(span.width).fill(rgbToHex(span.bg).toLowerCase()),
          )
          expect(new Set(cells.slice(x, x + width))).toEqual(
            new Set([color.toLowerCase()]),
          )
        }
      }

      await ui.mockMouse.moveTo(x + 4, bottom)
      await ui.flush()
      expectFill(colors.hover)
      await ui.mockMouse.moveTo(x + 4, y)
      await ui.flush()
      expectFill(colors.hover)
      await ui.mockMouse.moveTo(x + 4, bottom + 1)
      await ui.flush()
      expectFill(colors.background)

      ui.mockInput.pressArrow("down")
      await ui.flush()
      expectFill(colors.fieldFocus)
      await ui.mockMouse.click(x + width - 1, bottom)
      await waitForUpdate(ui, result)
    })
  },
)
