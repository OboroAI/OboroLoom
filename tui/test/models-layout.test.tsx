import { expect, spyOn, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { rgbToHex } from "@opentui/core"
import { modelCards, modelStartupChecks } from "../src/constants/models"
import { loadMusicCore } from "../src/core"
import { App } from "../src/tui"
import * as audioSetup from "../src/audio-setup"
import { colors } from "../src/constants/tui"
import { waitForProviderIndicator } from "../test-support/providers"
import { clickText, navigationCore } from "../test-support/navigation"
import { waitForUpdate, withCleanConfig } from "../test-support/app"

test.each(["en", "ru"] as const)(
  "Model cards share the provider grid at one through four columns in %s",
  async (language) => {
    const footerActions =
      language === "ru" ? /Глубина.*(?:Аудио|Окружение)/ : /Depth.*Audio/

    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory, language)
      await using ui = await testRender(() => <App core={core} />, {
        width: 240,
        height: 48,
      })
      ui.mockInput.pressKey("4")

      for (const [width, count] of [
        [48, 1],
        [136, 2],
        [194, 3],
        [240, 4],
      ] as const) {
        ui.resize(width, 48)
        await ui.flush()
        const cards = modelCards
          .slice(0, count)
          .map(({ id }) => ui.renderer.root.findDescendantById(`model-${id}`)!)
        expect(cards.every(Boolean)).toBe(true)
        expect(new Set(cards.map((card) => card.y)).size).toBe(1)
        expect(new Set(cards.map((card) => card.x)).size).toBe(count)
        expect(new Set(cards.map((card) => card.width)).size).toBe(1)
        expect(ui.captureCharFrame()).toContain(
          language === "ru" ? "Модели и режимы" : "Models & Modes",
        )
        expect(ui.captureCharFrame()).toContain("●")
        expect(ui.captureCharFrame()).not.toMatch(
          /m Catalog|c CLAP|u Music|d Depth|e Audio/,
        )
      }

      for (const [width, height] of [
        [80, 24],
        [24, 10],
        [22, 8],
      ]) {
        ui.resize(width, height)
        await ui.flush()
        const lines = ui.captureCharFrame().trimEnd().split("\n")
        expect(lines.length).toBeLessThanOrEqual(height)
        expect(lines.every((line) => Array.from(line).length <= width)).toBe(
          true,
        )
        expect(lines[0]).toContain(
          language === "ru" ? "Модели и режимы" : "Models & Modes",
        )
        expect(ui.captureCharFrame()).toContain(
          language === "ru" ? "Выбран" : "Selected",
        )
        expect(lines.slice(-2).join("\n")).toMatch(footerActions)
      }
    })
  },
)

test("Model shortcuts and card clicks do not change mode; only Use Mode selects it", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    await using ui = await testRender(() => <App core={core} />, {
      width: 136,
      height: 48,
      useMouse: true,
    })
    ui.mockInput.pressKey("4")
    await waitForUpdate(ui, "▸ Models & Modes")
    for (const key of [
      "m",
      "c",
      "u",
      "s",
      "x",
      "n",
      "h",
      "d",
      "e",
      "p",
      "v",
      "t",
    ])
      ui.mockInput.pressKey(key)
    await ui.flush()
    const lines = ui.captureCharFrame().trimEnd().split("\n")
    expect(lines.at(-1)).toMatch(
      /Mode: Catalog metadata  ·  Depth: Balance  ·  Audio runtime/,
    )
    expect(lines.slice(0, -1).join("\n")).not.toMatch(
      /Mode: |Depth: |Save runtime/,
    )
    const firstCard = ui.renderer.root.findDescendantById("model-metadata")!
    expect(lines.slice(0, firstCard.y).join("\n")).not.toContain(
      "Audio runtime",
    )
    await clickText(ui, "CLAP")
    expect(ui.captureCharFrame()).toContain("Mode: Catalog metadata")
    await clickText(ui, "Use Mode")
    await waitForUpdate(ui, "Mode: CLAP")

    ui.resize(194, 100)
    await ui.flush()
    const footer = ui.captureCharFrame().trimEnd().split("\n")
    await ui.mockMouse.click(
      footer.at(-1)!.indexOf("Audio runtime"),
      footer.length - 1,
    )
    await waitForUpdate(ui, "Save runtime")
    ui.mockInput.pressEscape()
    await waitForUpdate(ui, /^(?![\s\S]*Save runtime)/)
  })
})

test("Model checks stay in the button, can be cancelled, and update the availability dot", async () => {
  const reply = Promise.withResolvers<string>()
  const verified = Promise.withResolvers<string>()
  let clapCalls = 0
  let firstSignal: AbortSignal | undefined
  const verify = spyOn(audioSetup, "verifyLocalAnalyzer").mockImplementation(
    async (_settings, model, signal) => {
      if (model !== "clap") throw new Error("Unavailable")
      clapCalls++
      if (clapCalls === 1) {
        firstSignal = signal
        return reply.promise
      }
      return verified.promise
    },
  )

  try {
    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory)
      await using ui = await testRender(() => <App core={core} />, {
        width: 136,
        height: 48,
        useMouse: true,
      })
      ui.mockInput.pressKey("4")
      await waitForUpdate(ui, "Checking model…")
      await waitForProviderIndicator(ui, "CLAP", colors.error)
      const firstIndicator = ui
        .captureSpans()
        .lines.flatMap((line) => line.spans)
        .find((span) => span.text.includes("●"))!
      expect(rgbToHex(firstIndicator.fg).toLowerCase()).toBe(
        colors.success.toLowerCase(),
      )
      expect(ui.captureCharFrame().match(/Checking model…/g)).toHaveLength(1)
      expect(ui.captureCharFrame()).not.toContain("Checking model and decoder")
      await clickText(ui, "Checking model…")
      expect(firstSignal?.aborted).toBe(true)
      reply.resolve("Stale success")
      await waitForUpdate(ui, "Check model")
      await waitForProviderIndicator(ui, "CLAP", colors.error)
      await clickText(ui, "Check model")
      await waitForUpdate(ui, "Checking model…")
      verified.resolve("Model loaded · FFmpeg and FFprobe available")
      await waitForProviderIndicator(ui, "CLAP", colors.success)
      expect(ui.captureCharFrame()).not.toContain("Model loaded")
      expect(ui.captureCharFrame()).not.toContain("Stale success")
      expect(ui.captureCharFrame()).toContain("Mode: Catalog metadata")

      const card = ui.renderer.root.findDescendantById("model-clap")!
      const lines = ui.captureCharFrame().split("\n")
      expect(
        lines
          .slice(card.y, card.y + card.height)
          .map((line) => line.slice(card.x, card.x + card.width))
          .join("\n"),
      ).not.toContain("↓")

      const missing = ui.renderer.root.findDescendantById("model-music-clap")!
      const actions = lines
        .slice(missing.y, missing.y + missing.height)
        .find((line) =>
          line.slice(missing.x, missing.x + missing.width).includes("↓"),
        )!
      expect(actions.indexOf("↓", missing.x)).toBeGreaterThan(
        actions.indexOf("Check model", missing.x),
      )
      expect(actions.slice(missing.x, missing.x + missing.width)).toMatch(
        /↓ (?:—|≈\(\d+ (?:[KMG]iB|B)\)) +│$/,
      )

      await core.modelAvailability.update("clap", { available: false })
      await waitForProviderIndicator(ui, "CLAP", colors.error)
      const failed = ui
        .captureCharFrame()
        .split("\n")
        .slice(card.y, card.y + card.height)
        .map((line) => line.slice(card.x, card.x + card.width))
        .join("\n")
      expect(failed).not.toContain("↓")
      expect(clapCalls).toBe(2)
    })
  } finally {
    reply.resolve("Done")
    verified.resolve("Done")
    verify.mockRestore()
  }
})

test("TUI restores green models without probes or download buttons and retries failed ones on restart", async () => {
  const checked: string[] = []
  const verify = spyOn(audioSetup, "verifyLocalAnalyzer").mockImplementation(
    async (_settings, model) => {
      checked.push(model)
      return "Ready"
    },
  )

  try {
    await withCleanConfig(async (directory) => {
      const initial = await navigationCore(directory)
      for (const model of modelStartupChecks)
        await initial.modelAvailability.update(model, {
          available: true,
          downloaded: true,
        })

      const restored = await loadMusicCore(initial.path)
      {
        await using ui = await testRender(() => <App core={restored} />, {
          width: 136,
          height: 48,
        })
        await ui.flush()
        expect(checked).toEqual([])
        ui.mockInput.pressKey("4")
        await waitForProviderIndicator(ui, "CLAP", colors.success)
        expect(ui.captureCharFrame()).not.toContain("Checking model…")
        expect(ui.captureCharFrame()).not.toContain("↓")

        await restored.modelAvailability.update("clap", { available: false })
        await waitForProviderIndicator(ui, "CLAP", colors.error)
        expect(checked).toEqual([])
      }

      const restarted = await loadMusicCore(initial.path)
      await using ui = await testRender(() => <App core={restarted} />, {
        width: 136,
        height: 48,
      })
      await ui.flush()
      expect(checked).toEqual(["clap"])
      ui.mockInput.pressKey("4")
      await waitForProviderIndicator(ui, "CLAP", colors.success)
      expect(ui.captureCharFrame()).not.toContain("↓")
    })
  } finally {
    verify.mockRestore()
  }
})
