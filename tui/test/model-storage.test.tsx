import { expect, spyOn, test } from "bun:test"
import { testRender } from "@opentui/solid"
import * as audio from "../src/audio-setup"
import * as installation from "../src/model-installation"
import { modelActionSymbols } from "../src/constants/model-installation"
import { App } from "../src/tui"
import { clickText, navigationCore } from "../test-support/navigation"
import { waitForUpdate, withCleanConfig } from "../test-support/app"

test("Model actions show measured and estimated binary sizes and refresh after installation and removal", async () => {
  let installed = false
  const inspect = spyOn(installation, "inspectModelStorage").mockImplementation(
    async () => ({
      clap: { installedBytes: 1024 ** 3, downloadBytes: 0 },
      "music-clap": {
        installedBytes: installed ? 2 * 1024 ** 3 : 0,
        downloadBytes: installed ? 0 : 512 * 1024 ** 2,
      },
    }),
  )
  const verify = spyOn(audio, "verifyLocalAnalyzer").mockImplementation(
    async (_settings, model) => {
      if (model === "music-clap" && installed) return "Ready"
      throw new Error("Missing")
    },
  )
  const download = spyOn(audio, "prepareWeights").mockImplementation(
    async () => {
      installed = true
      return "Installed"
    },
  )
  const remove = spyOn(installation, "removeModel").mockImplementation(
    async () => {
      installed = false
      return { "music-clap": false }
    },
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
        height: 48,
        useMouse: true,
      })
      ui.mockInput.pressKey("4")
      await waitForUpdate(ui, "↓ ≈(512 MiB)")
      expect(ui.captureCharFrame()).toContain(
        `${modelActionSymbols.remove} (1 GiB)`,
      )

      await clickText(ui, "↓ ≈(512 MiB)")
      await waitForUpdate(ui, `${modelActionSymbols.remove} (2 GiB)`)
      await clickText(ui, `${modelActionSymbols.remove} (2 GiB)`)
      await waitForUpdate(ui, "Remove model?")
      expect(remove).not.toHaveBeenCalled()
      ui.mockInput.pressTab()
      ui.mockInput.pressEnter()
      await waitForUpdate(ui, "↓ ≈(512 MiB)")
      expect(core.modelAvailability.get("music-clap")?.downloaded).toBe(false)
      expect(core.discovery.settings.model).toBe("metadata")
      expect(inspect.mock.calls.length).toBeGreaterThanOrEqual(3)
    })
  } finally {
    inspect.mockRestore()
    verify.mockRestore()
    download.mockRestore()
    remove.mockRestore()
  }
})
