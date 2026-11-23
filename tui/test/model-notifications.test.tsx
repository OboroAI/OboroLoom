import { expect, spyOn, test } from "bun:test"
import { rgbToHex } from "@opentui/core"
import { testRender } from "@opentui/solid"
import * as installation from "../src/model-installation"
import { modelActionSymbols } from "../src/constants/model-installation"
import { modelStartupChecks } from "../src/constants/models"
import { colors } from "../src/constants/tui"
import { App } from "../src/tui"
import { withCleanConfig, waitForUpdate } from "../test-support/app"
import { clickModelAction } from "../test-support/models"
import { clickText, navigationCore } from "../test-support/navigation"

test("Removal requires confirmation, retry confirms again, and notification trash leaves an empty indicator", async () => {
  const remove = spyOn(installation, "removeModel")
    .mockRejectedValueOnce(new Error("Cache is read-only"))
    .mockResolvedValue({ clap: false, hybrid: false })
  try {
    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory)
      for (const model of modelStartupChecks)
        await core.modelAvailability.update(model, {
          available: true,
          downloaded: true,
        })
      await using ui = await testRender(() => <App core={core} />, {
        width: 136,
        height: 40,
        useMouse: true,
      })
      ui.mockInput.pressKey("4")
      await waitForUpdate(ui, "CLAP")

      await clickModelAction(ui, "clap", modelActionSymbols.remove)
      await waitForUpdate(ui, "Remove model?")
      expect(remove).not.toHaveBeenCalled()
      ui.mockInput.pressEnter()
      await waitForUpdate(ui, /^(?![\s\S]*Remove model\?)/)
      expect(remove).not.toHaveBeenCalled()
      await clickModelAction(ui, "clap", modelActionSymbols.remove)
      await waitForUpdate(ui, "Remove model?")
      ui.mockInput.pressEscape()
      await waitForUpdate(ui, /^(?![\s\S]*Remove model\?)/)
      expect(remove).not.toHaveBeenCalled()

      await clickModelAction(ui, "clap", modelActionSymbols.remove)
      await waitForUpdate(ui, "Remove model?")
      const confirm = ui.renderer.root.findDescendantById(
        "confirm-model-removal",
      )!
      await ui.mockMouse.click(confirm.x + 1, confirm.y)
      await waitForUpdate(ui, modelActionSymbols.idle)
      await clickText(ui, modelActionSymbols.idle)
      await waitForUpdate(ui, "Cache is read-only")
      await clickText(ui, "Close")
      const failed = ui
        .captureSpans()
        .lines.at(-1)!
        .spans.find((span) => span.text.includes(modelActionSymbols.idle))!
      expect(rgbToHex(failed.fg).toLowerCase()).toBe(colors.error.toLowerCase())
      const indicator = ui.renderer.root.findDescendantById(
        "model-downloads-button",
      )!
      expect(indicator.width).toBe(3)
      expect(
        ui
          .captureCharFrame()
          .split("\n")
          [indicator.y].slice(indicator.x, indicator.x + indicator.width),
      ).toBe(` ${modelActionSymbols.idle} `)

      await clickText(ui, modelActionSymbols.idle)
      await waitForUpdate(ui, "Notifications")
      await clickText(ui, "Retry")
      await waitForUpdate(ui, "Remove model?")
      expect(remove).toHaveBeenCalledTimes(1)
      ui.mockInput.pressTab()
      ui.mockInput.pressEnter()
      await waitForUpdate(ui, /^(?![\s\S]*Remove model\?)/)
      const notificationButton = ui.renderer.root.findDescendantById(
        "model-downloads-button",
      )!
      await ui.mockMouse.click(notificationButton.x + 1, notificationButton.y)
      await waitForUpdate(ui, "Removed")
      expect(remove).toHaveBeenCalledTimes(2)
      expect(ui.captureCharFrame()).not.toContain("Dismiss")
      expect(ui.captureCharFrame()).toContain("Clear all")
      const closeRow = ui
        .captureCharFrame()
        .split("\n")
        .find((line) => line.includes("Close"))!
      expect(closeRow.indexOf("Close")).toBeGreaterThan(68)
      await clickText(ui, "Close")
      const succeeded = ui
        .captureSpans()
        .lines.at(-1)!
        .spans.find((span) => span.text.includes(modelActionSymbols.idle))!
      expect(rgbToHex(succeeded.fg).toLowerCase()).toBe(
        colors.success.toLowerCase(),
      )

      await clickText(ui, modelActionSymbols.idle)
      await waitForUpdate(ui, "Notifications")
      const trash = ui.renderer.root.findDescendantById(
        "notification-dismiss-2",
      )!
      await ui.mockMouse.click(trash.x + 1, trash.y)
      await waitForUpdate(ui, "No notifications")
      expect(ui.captureCharFrame()).not.toContain("Clear all")
      await clickText(ui, "Close")
      const empty = ui.renderer.root.findDescendantById(
        "model-downloads-button",
      )!
      expect(empty.width).toBe(3)
      expect(
        ui
          .captureCharFrame()
          .split("\n")
          [empty.y].slice(empty.x, empty.x + empty.width),
      ).toBe(` ${modelActionSymbols.empty} `)
      const emptyIcon = ui
        .captureSpans()
        .lines.at(-1)!
        .spans.find((span) => span.text.includes(modelActionSymbols.empty))!
      expect(rgbToHex(emptyIcon.fg).toLowerCase()).toBe(
        colors.muted.toLowerCase(),
      )
      await ui.mockMouse.click(empty.x + 1, empty.y)
      await waitForUpdate(ui, "No notifications")
      expect(remove).toHaveBeenCalledTimes(2)
      expect(core.modelAvailability.get("clap")?.downloaded).toBe(false)
    })
  } finally {
    remove.mockRestore()
  }
})

test.each(["en", "ru"] as const)(
  "Removal confirmation fits compact terminals and preserves footer actions in %s",
  async (language) => {
    const labels =
      language === "ru"
        ? {
            title: "Удалить модель?",
            cancel: "Отмена",
            remove: "Удалить",
            help: "Справка",
            quit: "Выход",
            closed: /^(?![\s\S]*Удалить модель\?)/,
          }
        : {
            title: "Remove model?",
            cancel: "Cancel",
            remove: "Delete",
            help: "Help",
            quit: "Quit",
            closed: /^(?![\s\S]*Remove model\?)/,
          }
    const remove = spyOn(installation, "removeModel").mockResolvedValue({})
    try {
      await withCleanConfig(async (directory) => {
        const core = await navigationCore(directory, language)
        for (const model of modelStartupChecks)
          await core.modelAvailability.update(model, {
            available: true,
            downloaded: true,
          })
        await using ui = await testRender(() => <App core={core} />, {
          width: 136,
          height: 40,
          useMouse: true,
        })
        ui.mockInput.pressKey("4")
        await waitForUpdate(ui, "CLAP")
        await clickModelAction(ui, "clap", modelActionSymbols.remove)
        await waitForUpdate(ui, labels.title)
        for (const [width, height] of [
          [80, 24],
          [48, 18],
          [22, 8],
        ]) {
          ui.resize(width, height)
          await ui.flush()
          const frame = ui.captureCharFrame()
          expect(frame).toContain(labels.cancel)
          expect(frame).toContain(labels.remove)
          expect(frame.trimEnd().split("\n").at(-1)).toContain(labels.help)
          expect(frame.trimEnd().split("\n").at(-1)).toContain(labels.quit)
          expect(frame.trimEnd().split("\n").length).toBeLessThanOrEqual(height)
          expect(
            frame.split("\n").every((line) => Bun.stringWidth(line) <= width),
          ).toBe(true)
        }
        ui.mockInput.pressKey("5")
        await ui.flush()
        expect(ui.captureCharFrame()).toContain(labels.title)
        ui.mockInput.pressEscape()
        await waitForUpdate(ui, labels.closed)
        expect(remove).not.toHaveBeenCalled()
      })
    } finally {
      remove.mockRestore()
    }
  },
)
