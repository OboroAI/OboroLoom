import { expect, spyOn, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { rgbToHex } from "@opentui/core"
import { App } from "../src/tui"
import * as audio from "../src/audio-setup"
import * as installation from "../src/model-installation"
import { modelStartupChecks } from "../src/constants/models"
import {
  downloadProgressInterval,
  modelActionSymbols,
} from "../src/constants/model-installation"
import { colors } from "../src/constants/tui"
import { clickText, navigationCore } from "../test-support/navigation"
import { waitForUpdate, withCleanConfig } from "../test-support/app"
import { waitForProviderIndicator } from "../test-support/providers"
import { clickModelAction } from "../test-support/models"
import type { ModelProgressReporter } from "../src/types/model-installation"

test("Download modal shows FIFO jobs, measured progress and cancellation without changing the current tab", async () => {
  const first = Promise.withResolvers<string>()
  const started: string[] = []
  const installed = new Set<string>()
  const signals: AbortSignal[] = []
  let report: ModelProgressReporter | undefined
  const download = spyOn(audio, "prepareWeights").mockImplementation(
    async (_settings, model, signal, progress) => {
      started.push(model)
      signals.push(signal)
      report = progress
      progress?.({
        stage: "weights",
        completed: 32 * 1024 ** 2,
        total: 64 * 1024 ** 2,
        remainingSeconds: 12,
      })
      if (model === "clap") {
        const result = await first.promise
        installed.add(model)
        return result
      }
      return new Promise<string>((_resolve, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        }),
      )
    },
  )
  const verify = spyOn(audio, "verifyLocalAnalyzer").mockImplementation(
    async (_settings, model) => {
      if (!installed.has(model)) throw new Error("Not installed")
      return "Ready"
    },
  )

  try {
    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory)
      for (const model of modelStartupChecks)
        if (model !== "clap" && model !== "music-clap")
          await core.modelAvailability.update(model, {
            available: true,
            downloaded: true,
          })
      await using ui = await testRender(() => <App core={core} />, {
        width: 136,
        height: 48,
        useMouse: true,
      })
      ui.mockInput.pressKey("4")
      await waitForUpdate(ui, "Check model")
      await clickText(ui, "↓")
      await ui.waitForFrame(() => started.includes("clap"))
      await clickText(ui, "↓")
      expect(started).toEqual(["clap"])

      const footer = ui.renderer.root.findDescendantById(
        "model-downloads-button",
      )!
      expect(footer.x).toBeLessThanOrEqual(1)
      expect(footer.width).toBe(3)
      const footerIcon = () =>
        ui
          .captureCharFrame()
          .split("\n")
          [footer.y].slice(footer.x, footer.x + footer.width)
      expect(footerIcon()).toBe(` ${modelActionSymbols.install} `)
      await Bun.sleep(downloadProgressInterval + 20)
      await ui.flush()
      expect(footerIcon()).toBe(` ${modelActionSymbols.install} `)
      await ui.mockMouse.click(footer.x + 1, footer.y)
      await waitForUpdate(ui, "Notifications")
      expect(ui.captureCharFrame()).toContain("32.0 MiB left · ~12s")
      expect(ui.captureCharFrame()).toContain("Queued")
      expect(ui.captureCharFrame()).toMatch(/█+░+/)
      ui.mockInput.pressKey("2")
      await ui.flush()
      expect(ui.captureCharFrame()).toContain("Notifications")
      ui.mockInput.pressEscape()
      await ui.flush()
      expect(signals[0].aborted).toBe(false)
      expect(ui.captureCharFrame()).toContain("Models & Modes")

      report?.({
        stage: "weights",
        completed: 64 * 1024 ** 2,
        total: 64 * 1024 ** 2,
      })
      first.resolve("Installed")
      await waitForProviderIndicator(ui, "CLAP", colors.success)
      await ui.waitForFrame(() => started.includes("music-clap"))
      const ready = ui.renderer.root.findDescendantById("model-clap")!
      expect(
        ui
          .captureCharFrame()
          .split("\n")
          .slice(ready.y, ready.y + ready.height)
          .join("\n"),
      ).toContain(modelActionSymbols.remove)

      await ui.mockMouse.click(footer.x + 1, footer.y)
      await waitForUpdate(ui, "Notifications")
      expect(ui.captureCharFrame()).toContain("Ready")
      await clickText(ui, "Clear all")
      expect(ui.captureCharFrame()).not.toContain("Ready")
      expect(ui.captureCharFrame()).not.toContain("Clear all")
      expect(ui.captureCharFrame()).toContain("32.0 MiB left · ~12s")
      expect(signals[1].aborted).toBe(false)
      expect(started).toEqual(["clap", "music-clap"])
      expect(core.modelAvailability.get("clap")?.downloaded).toBe(true)
      await clickText(ui, "Cancel all")
      await waitForUpdate(ui, "Cancelled")
      expect(signals[1].aborted).toBe(true)
      expect(core.modelAvailability.get("music-clap")?.available).not.toBe(true)
      await clickText(ui, "Close")
      await ui.flush()
      expect(ui.captureCharFrame()).not.toContain("Notifications")
      const indicator = ui
        .captureSpans()
        .lines.at(-1)!
        .spans.find((span) => span.text.includes(modelActionSymbols.idle))!
      expect(rgbToHex(indicator.fg).toLowerCase()).toBe(
        colors.warning.toLowerCase(),
      )
    })
  } finally {
    first.resolve("Finished")
    download.mockRestore()
    verify.mockRestore()
  }
})

test.each(["en", "ru"] as const)(
  "Download modal stays within wide, narrow and minimum terminals in %s",
  async (language) => {
    const hold = Promise.withResolvers<string>()
    const download = spyOn(audio, "prepareWeights").mockImplementation(
      async (_settings, _model, signal, progress) => {
        progress?.({
          stage: "dependencies",
          label: "torch",
          completed: 12 * 1024 ** 2,
          total: 90 * 1024 ** 2,
          remainingSeconds: 80,
        })
        signal.addEventListener("abort", () => hold.reject(signal.reason), {
          once: true,
        })
        return hold.promise
      },
    )
    const verify = spyOn(audio, "verifyLocalAnalyzer").mockResolvedValue(
      "Ready",
    )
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
          height: 48,
          useMouse: true,
        })
        ui.mockInput.pressKey("4")
        await waitForUpdate(ui, "CLAP")
        await core.modelAvailability.update("clap", {
          available: false,
          downloaded: false,
        })
        await clickText(ui, "↓")
        const footer = ui.renderer.root.findDescendantById(
          "model-downloads-button",
        )!
        await ui.mockMouse.click(footer.x + 1, footer.y)
        await waitForUpdate(
          ui,
          language === "ru" ? "Уведомления" : "Notifications",
        )
        for (const [width, height] of [
          [136, 48],
          [48, 24],
          [22, 8],
        ]) {
          ui.resize(width, height)
          await ui.flush()
          const frame = ui.captureCharFrame()
          expect(frame).toContain(language === "ru" ? "Закрыть" : "Close")
          expect(frame.trimEnd().split("\n").at(-1)).toContain(
            language === "ru" ? "Справка" : "Help",
          )
          expect(frame.trimEnd().split("\n").at(-1)).toContain(
            language === "ru" ? "Выход" : "Quit",
          )
          expect(frame.trimEnd().split("\n").length).toBeLessThanOrEqual(height)
          expect(
            frame.split("\n").every((line) => Bun.stringWidth(line) <= width),
          ).toBe(true)
        }
        ui.mockInput.pressEscape()
        await Bun.sleep(30)
        await ui.waitForFrame(
          (frame) =>
            !frame.includes(
              language === "ru" ? "Уведомления" : "Notifications",
            ),
        )
      })
    } finally {
      hold.resolve("Finished")
      download.mockRestore()
      verify.mockRestore()
    }
  },
)

test("Trash removes a cached model and resets dependent availability", async () => {
  const remove = spyOn(installation, "removeModel").mockResolvedValue({
    mert: false,
    "mert-mixed": false,
    hybrid: false,
  })
  const verify = spyOn(audio, "verifyLocalAnalyzer").mockResolvedValue("Ready")
  try {
    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory)
      for (const model of modelStartupChecks)
        await core.modelAvailability.update(model, {
          available: true,
          downloaded: true,
        })
      await using ui = await testRender(() => <App core={core} />, {
        width: 194,
        height: 48,
        useMouse: true,
      })
      ui.mockInput.pressKey("4")
      await waitForUpdate(ui, "MERT")
      await clickModelAction(ui, "mert", modelActionSymbols.remove)
      await waitForUpdate(ui, "Remove model?")
      expect(remove).not.toHaveBeenCalled()
      expect(ui.captureCharFrame()).toContain(
        "Also affected · MERT Mixed, CLAP + MERT",
      )
      expect(ui.captureCharFrame().trimEnd().split("\n").at(-1)).toMatch(
        /Help  ·  Quit/,
      )
      ui.mockInput.pressTab()
      ui.mockInput.pressEnter()
      await waitForUpdate(ui, modelActionSymbols.idle)
      await waitForProviderIndicator(ui, "MERT", colors.error)
      expect(remove.mock.calls[0][1]).toBe("mert")
      expect(core.modelAvailability.get("mert-mixed")?.downloaded).toBe(false)
      expect(core.modelAvailability.get("hybrid")?.available).toBe(false)
      expect(core.modelAvailability.get("clap")?.available).toBe(true)
    })
  } finally {
    remove.mockRestore()
    verify.mockRestore()
  }
})

test.each([1, 2])(
  "Finishing a download moves focus from a disappearing control to Close (%s tabs)",
  async (tabs) => {
    const hold = Promise.withResolvers<string>()
    const download = spyOn(audio, "prepareWeights").mockReturnValue(
      hold.promise,
    )
    const verify = spyOn(audio, "verifyLocalAnalyzer").mockResolvedValue(
      "Ready",
    )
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
        await core.modelAvailability.update("clap", {
          available: false,
          downloaded: false,
        })
        await clickText(ui, "↓")
        const footer = ui.renderer.root.findDescendantById(
          "model-downloads-button",
        )!
        await ui.mockMouse.click(footer.x + 1, footer.y)
        await waitForUpdate(ui, "Notifications")
        for (let index = 0; index < tabs; index++)
          ui.mockInput.pressTab({ shift: true })
        await ui.flush()

        hold.resolve("Installed")
        await waitForUpdate(ui, "Ready")
        ui.mockInput.pressEnter()
        await ui.waitForFrame((frame) => !frame.includes("Notifications"))
        expect(download).toHaveBeenCalledTimes(1)
      })
    } finally {
      hold.resolve("Finished")
      download.mockRestore()
      verify.mockRestore()
    }
  },
)
