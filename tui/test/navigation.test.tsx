import { expect, test } from "bun:test"
import { rgbToHex } from "@opentui/core"
import { testRender } from "@opentui/solid"
import { version } from "../package.json"
import { colors } from "../src/constants/tui"
import { loadMusicCore } from "../src/core"
import { App } from "../src/tui"
import { clickText, navigationCore } from "../test-support/navigation"
import { waitForUpdate, withCleanConfig } from "../test-support/app"

test("navigation and footer expose every section and direct keys retain the original section order", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    await using ui = await testRender(() => <App core={core} />, {
      width: 160,
      height: 40,
      useMouse: true,
    })
    await waitForUpdate(ui, "▸ Discovery")
    expect(ui.captureCharFrame().match(/Settings/g)).toHaveLength(1)
    expect(ui.captureCharFrame().trimEnd().split("\n").at(-1)).toContain(
      "Settings",
    )
    expect(ui.captureCharFrame()).not.toContain("♪")
    expect(ui.captureCharFrame()).not.toContain("≡")
    await clickText(ui, "Library")
    await waitForUpdate(ui, "Evening Signal")
    await clickText(ui, "Providers")
    await waitForUpdate(ui, "▸ Providers")
    await clickText(ui, "Settings")
    await waitForUpdate(ui, "Catalog · 2 tracks")
    expect(ui.captureCharFrame().split("\n")[0]).toContain("Settings")
    const settings = ui
      .captureSpans()
      .lines.at(-1)!
      .spans.find((span) => span.text.includes("Settings"))!
    expect(rgbToHex(settings.fg).toLowerCase()).toBe(
      colors.accent.toLowerCase(),
    )
    await clickText(ui, "Library")
    await waitForUpdate(ui, "▸ Library")
    await clickText(ui, "Settings")
    await waitForUpdate(ui, "Catalog · 2 tracks")

    for (const [key, label] of [
      ["1", "Discovery"],
      ["2", "Library"],
      ["3", "Memory"],
      ["4", "Models & Modes"],
      ["5", "Providers"],
      ["6", "Settings"],
    ]) {
      ui.mockInput.pressKey(key)
      await waitForUpdate(
        ui,
        label === "Settings" ? "Catalog · 2 tracks" : `▸ ${label}`,
      )
      expect(ui.captureCharFrame().split("\n")[0]).toContain(label)
    }
  })
})

test("manual collapse survives resize, temporary menus close, and content responds to its available width", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    await using ui = await testRender(() => <App core={core} />, {
      width: 112,
      height: 30,
      useMouse: true,
    })
    ui.mockInput.pressKey("2")
    await waitForUpdate(ui, "Evening Signal")
    const details = () => ui.renderer.root.findDescendantById("track-details")
    expect(details()).toBeUndefined()
    ui.mockInput.pressKey("[")
    await waitForUpdate(ui, "Credits")
    expect(details()).toBeDefined()
    expect(ui.captureCharFrame().split("\n")[0]).toContain("»")
    expect(ui.captureCharFrame()).not.toContain("Oboro Loom")
    expect(ui.captureCharFrame().trimEnd().split("\n").at(-1)).toContain(
      "Settings",
    )
    ui.resize(80, 24)
    await ui.flush()
    ui.resize(160, 40)
    await ui.flush()
    expect(ui.captureCharFrame()).not.toContain("Oboro Loom")

    ui.resize(80, 24)
    await ui.flush()
    await clickText(ui, "»")
    await waitForUpdate(ui, "System")
    expect(ui.captureCharFrame().split("\n")[0]).toContain("«")
    await clickText(ui, "Settings")
    expect(ui.captureCharFrame()).not.toContain("System")
    await waitForUpdate(ui, "Catalog · 2 tracks")
    await clickText(ui, "»")
    await clickText(ui, "Library")
    await waitForUpdate(ui, "Evening Signal")
    await clickText(ui, "»")
    await waitForUpdate(ui, "Music")
    await ui.mockMouse.click(70, 10)
    await ui.flush()
    expect(ui.captureCharFrame()).not.toContain("Music")
    expect(ui.captureCharFrame().split("\n")[0]).toContain("Library")

    ui.resize(160, 40)
    await ui.flush()
    expect(ui.captureCharFrame()).not.toContain("Oboro Loom")
    ui.mockInput.pressKey("[")
    await waitForUpdate(ui, "Oboro Loom")
    ui.resize(111, 30)
    await ui.flush()
    expect(ui.captureCharFrame()).not.toContain("Oboro Loom")
    ui.resize(112, 30)
    await waitForUpdate(ui, "Oboro Loom")
  })
})

test("menu keys are isolated from the content and typing a bracket does not open navigation", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    await using ui = await testRender(() => <App core={core} />, {
      width: 80,
      height: 24,
    })
    ui.mockInput.pressKey("2")
    await waitForUpdate(ui, "Evening Signal")
    ui.mockInput.pressKey("[")
    await waitForUpdate(ui, "Music")
    ui.mockInput.pressArrow("down")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Saved searches")
    expect(ui.captureCharFrame()).not.toContain("Music")

    ui.mockInput.pressKey("[")
    ui.mockInput.pressArrow("right")
    await waitForUpdate(ui, "System")
    expect(ui.captureCharFrame().split("\n")[0]).toContain("Memory")
    ui.mockInput.pressArrow("down")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Catalog metadata")

    ui.mockInput.pressKey("/")
    await ui.mockInput.typeText("[ambient]")
    await ui.flush()
    expect(ui.captureCharFrame()).toContain("[ambient]")
    expect(ui.captureCharFrame()).not.toContain("Music")
    ui.mockInput.pressEscape()
    await waitForUpdate(ui, "Help")
    ui.mockInput.pressKey("[")
    await waitForUpdate(ui, "Music")
    ui.mockInput.pressEscape()
    await waitForUpdate(ui, "Help")
    expect(ui.captureCharFrame()).not.toContain("Music")
  })
})

function expectFooterLayout(
  lines: string[],
  width: number,
  height: number,
  language: string,
) {
  const footerRow = lines.findIndex((line) => line.includes("○"))
  expect(footerRow).toBeGreaterThanOrEqual(height - 2)
  if (footerRow === height - 2) {
    expect(lines[footerRow]).toMatch(
      language === "ru" ? /○ +Режим.*Глубина.*Аудио/ : /○ +Mode.*Depth.*Audio/,
    )
  }

  if (height >= 12) {
    expect(lines[footerRow - 1]).toBe("▁".repeat(width))
  } else {
    expect(lines).not.toContain("▁".repeat(width))
  }
}

test.each(["en", "ru"] as const)(
  "shell and compact menu fit the supported terminal sizes in %s",
  async (language) => {
    const labels =
      language === "ru"
        ? {
            page: "Поиск",
            library: "Медиатека",
            settings: "Настройки",
            system: "Система",
            help: "Справка",
            quit: "Выход",
          }
        : {
            page: "Discovery",
            library: "Library",
            settings: "Settings",
            system: "System",
            help: "Help",
            quit: "Quit",
          }

    await withCleanConfig(async (directory) => {
      const core = await navigationCore(directory, language)
      await using ui = await testRender(() => <App core={core} />, {
        width: 160,
        height: 40,
      })

      for (const [width, height] of [
        [160, 40],
        [112, 30],
        [112, 14],
        [112, 13],
        [111, 30],
        [80, 24],
        [32, 12],
        [31, 12],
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
        expect(lines[0]).toContain(labels.page)
        expect(lines.at(-1)).toContain(labels.help)
        expect(lines.at(-1)).toContain(labels.quit)
        expect(lines.at(-1)).not.toMatch(/\[|\?|↑↓|Tab|Esc|│/)
        expectFooterLayout(lines, width, height, language)
        if (width >= 40) expect(lines.at(-1)).toContain(labels.settings)

        if (width >= 112 && height >= 14) {
          expect(lines[0]).toContain(`Oboro Loom · v${version}`)
          expect(lines[0]).toContain("«")
          expect(lines.at(-1)).toContain(labels.settings)
          expect(ui.captureCharFrame().split(labels.settings)).toHaveLength(2)
        }

        if (width < 112 || height < 14) {
          ui.mockInput.pressKey("[")
          await waitForUpdate(ui, labels.library)
          ui.mockInput.pressArrow("right")
          ui.mockInput.pressArrow("down")
          ui.mockInput.pressArrow("down")
          await waitForUpdate(ui, labels.settings)
          ui.mockInput.pressArrow("left")
          ui.mockInput.pressEscape()
          await waitForUpdate(ui, labels.help)
          expect(ui.captureCharFrame()).not.toContain(labels.system)
        }
      }
    })
  },
)

test("footer uses quiet surfaces and provider forms block header, panel and menu actions", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    await using ui = await testRender(() => <App core={core} />, {
      width: 160,
      height: 40,
      useMouse: true,
    })
    ui.mockInput.pressKey("5")
    await waitForUpdate(ui, "Spotify")
    const footer = ui.captureSpans().lines.at(-1)!.spans
    expect(
      footer.every(
        (span) =>
          rgbToHex(span.bg).toLowerCase() === colors.background.toLowerCase(),
      ),
    ).toBe(true)
    expect(footer.map((span) => span.text).join("")).toMatch(
      /^ ○ {2}Mode: Catalog metadata  ·  Depth: Balance  ·  Audio runtime +Settings  ·  Help  ·  Quit *$/,
    )
    ui.mockInput.pressArrow("down")
    ui.mockInput.pressArrow("down")
    ui.mockInput.pressKey("e")
    await waitForUpdate(ui, "Client ID")
    expect(ui.captureCharFrame().trimEnd().split("\n").at(-1)).toMatch(
      /Help  ·  Quit/,
    )
    await clickText(ui, "«")
    await clickText(ui, "Settings")
    await ui.mockInput.typeText("[")
    ui.mockInput.pressKey("1")
    await ui.flush()
    expect(ui.captureCharFrame()).toContain("Client ID")
    expect(ui.captureCharFrame()).not.toContain("▸ Settings")
    ui.mockInput.pressEscape()
    await waitForUpdate(ui, /^(?![\s\S]*Client ID)/)
    expect(ui.captureCharFrame()).toContain("▸ Providers")

    await clickText(ui, "Audio runtime")
    await waitForUpdate(ui, "Save runtime")
    ui.mockInput.pressEscape()
    await waitForUpdate(ui, /^(?![\s\S]*Save runtime)/)
  })
})

test("Audio runtime keeps the current screen visible and cycles the device select", async () => {
  await withCleanConfig(async (directory) => {
    const core = await navigationCore(directory)
    await using ui = await testRender(() => <App core={core} />, {
      width: 136,
      height: 36,
      useMouse: true,
    })

    await clickText(ui, "Audio runtime")
    await waitForUpdate(ui, "Save runtime")
    expect(ui.captureCharFrame()).toContain("▸ Discovery")

    ui.mockInput.pressTab()
    ui.mockInput.pressTab()
    ui.mockInput.pressArrow("right")
    await ui.waitForFrame((frame) => /◀ cpu ▶/.test(frame))
    ui.mockInput.pressArrow("right")
    await ui.waitForFrame((frame) => /◀ mps ▶/.test(frame))

    ui.mockInput.pressEnter()
    await waitForUpdate(ui, /^(?![\s\S]*Cancel)/)
    const saved = await loadMusicCore(core.path)
    expect(saved.discovery.settings.device).toBe("mps")
    await saved.close()

    await clickText(ui, "Audio runtime")
    await ui.waitForFrame((frame) => /◀ mps ▶/.test(frame))
    ui.resize(22, 8)
    await waitForUpdate(ui, "Cancel")
    await clickText(ui, "Cancel")
    await ui.waitFor(() => !ui.renderer.root.findDescendantById("ffprobe"))
    expect(ui.captureCharFrame().split("\n")[0]).toContain("Discovery")
    const reopened = await loadMusicCore(core.path)
    expect(reopened.discovery.settings.device).toBe("mps")
    await reopened.close()
  })
})
