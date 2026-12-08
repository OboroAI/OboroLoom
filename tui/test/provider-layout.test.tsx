import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { rgbToHex } from "@opentui/core"
import { colors } from "../src/constants/tui"
import { loadMusicCore } from "../src/core"
import { App } from "../src/tui"
import { waitForUpdate, withCleanConfig } from "../test-support/app"

test.each([
  ["en", false, "Enable", "Configure", "Test connection"],
  ["ru", true, "Отключить", "Настроить", "Проверить соединение"],
] as const)("Provider actions keep the toggle first and separate wrapped rows in %s", async (language, enabled, toggle, configure, check) => {
  await withCleanConfig(async () => {
    const loaded = await (await loadMusicCore()).configure({ language })
    const core = {
      ...loaded,
      providerStatus: loaded.providerStatus.map(source => source.id === "spotify" ? { ...source, enabled, configured: true } : source),
      checkProvider: async () => "Connected",
    }
    await using ui = await testRender(() => <App core={core} />, { width: 194, height: 48 })
    ui.mockInput.pressKey("5")
    ui.mockInput.pressArrow("down")
    ui.mockInput.pressArrow("down")

    for (const width of [194, 42]) {
      ui.resize(width, 48)
      await waitForUpdate(ui, "Spotify")
      const lines = ui.captureCharFrame().split("\n")
      const titleRow = lines.findIndex(line => line.includes("Spotify"))
      const titleColumn = lines[titleRow].indexOf("Spotify")
      const left = lines[titleRow].lastIndexOf("│", titleColumn) + 1
      const right = lines[titleRow].indexOf("│", titleColumn)
      const bottom = lines.findIndex((line, index) => index > titleRow && line[left - 1] === "╰")
      const card = lines.slice(titleRow + 1, bottom).map(line => line.slice(left, right))
      const toggleRow = card.findIndex(line => line.includes(toggle))
      const configureRow = card.findIndex(line => line.includes(configure))
      const checkRow = card.findIndex(line => line.includes(check))

      expect(lines[titleRow].slice(titleColumn, right)).toMatch(/Spotify +(?:On|Off|Вкл|Выкл) +●/)
      expect(toggleRow).toBeGreaterThanOrEqual(0)
      expect(configureRow).toBe(toggleRow)
      expect(card[toggleRow].indexOf(toggle)).toBeLessThan(card[toggleRow].indexOf(configure))
      expect(checkRow - configureRow).toBe(width === 194 ? 0 : 2)
      if (width === 42) expect(card[configureRow + 1].trim()).toBe("")
    }
  })
})

test("Provider grid supports one through four columns and compact forms keep their actions visible", async () => {
  await withCleanConfig(async () => {
    const core = await (await loadMusicCore()).configure({ listenBrainz: false })
    await using ui = await testRender(() => <App core={core} />, { width: 240, height: 48 })
    ui.mockInput.pressKey("5")

    for (const [width, titles] of [
      [48, ["ListenBrainz"]], [136, ["ListenBrainz", "Local tracks"]],
      [194, ["ListenBrainz", "Local tracks", "Spotify"]], [240, ["ListenBrainz", "Local tracks", "Spotify", "Deezer"]],
    ] as const) {
      ui.resize(width, 48)
      await ui.waitForFrame(frame => {
        const row = frame.split("\n").find(line => line.includes("ListenBrainz"))
        const cards = row?.slice(row.indexOf("ListenBrainz") - 3)
        return Boolean(cards && titles.every(title => cards.includes(title)) && cards.split("│").length === titles.length * 2 + 1)
      })
      expect(ui.captureCharFrame().split("\n").findIndex(line => line.includes("╭"))).toBe(3)
    }

    for (let index = 0; index < 6; index++) ui.mockInput.pressArrow("down")
    ui.resize(24, 10)
    await waitForUpdate(ui, "Navidrome")
    ui.mockInput.pressKey("e")
    await waitForUpdate(ui, "Server URL")
    expect(ui.captureCharFrame()).toMatch(/Connect +Cancel/)
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Required field")
    for (let index = 0; index < 3; index++) ui.mockInput.pressTab()
    await waitForUpdate(ui, "All fo")
    ui.mockInput.pressTab()
    ui.mockInput.pressTab()
    await ui.flush()
    const cancel = ui.captureSpans().lines.flatMap(line => line.spans).find(span => span.text.includes("Cancel"))!
    expect(rgbToHex(cancel.bg).toLowerCase()).toBe(colors.accent.toLowerCase())
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, /^(?![\s\S]*Server URL)/)
    expect(ui.captureCharFrame()).toContain("Navidrome")
    expect(ui.captureCharFrame()).not.toContain("Server URL")
  })
})

test("Russian provider forms keep save and cancel visible in a small terminal", async () => {
  await withCleanConfig(async () => {
    const core = await (await loadMusicCore()).configure({ listenBrainz: false, language: "ru" })
    await using ui = await testRender(() => <App core={core} />, { width: 24, height: 10 })
    ui.mockInput.pressKey("5")
    for (let index = 0; index < 6; index++) ui.mockInput.pressArrow("down")
    ui.mockInput.pressKey("e")
    await waitForUpdate(ui, "URL сервера")
    expect(ui.captureCharFrame()).toContain("Подключить")
    expect(ui.captureCharFrame()).toContain("Отмена")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Обязательное поле")
    expect(ui.captureCharFrame()).toContain("Подключить")
    expect(ui.captureCharFrame()).toContain("Отмена")
    ui.mockInput.pressEscape()
    await waitForUpdate(ui, /^(?![\s\S]*URL сервера)/)
    expect(ui.captureCharFrame()).toContain("Выкл")
  })
})

test("Provider field edges keep the cursor visible and accept typing", async () => {
  await withCleanConfig(async () => {
    const loaded = await loadMusicCore()
    const core = { ...loaded, checkProvider: async () => "Connected" }
    await using ui = await testRender(() => <App core={core} />, { width: 164, height: 40, useMouse: true })
    ui.mockInput.pressKey("5")
    ui.mockInput.pressArrow("down")
    ui.mockInput.pressArrow("down")
    ui.mockInput.pressKey("e")
    await waitForUpdate(ui, "Paste the app Client ID")

    const lines = ui.captureCharFrame().split("\n")
    const row = lines.findIndex(line => line.includes("Paste the app Client ID"))
    const fieldText = "Paste the app Client ID"
    const column = [...lines[row].split(fieldText)[0]].length
    const secretRow = lines.findIndex(line => line.includes("Paste the app Client Secret"))

    const spans = ui.captureSpans().lines
    const modalBorder = spans.flatMap(line => line.spans).find(span =>
      span.text.includes("▁") && rgbToHex(span.fg).toLowerCase() === colors.border.toLowerCase(),
    )
    const accentTop = (index: number) =>
      spans[index].spans.find(
        span =>
          span.text.includes("▁") &&
          rgbToHex(span.fg).toLowerCase() === colors.accent.toLowerCase(),
      )
    const fieldBorder = accentTop(row - 1) ?? accentTop(row - 2)
    expect(modalBorder).toBeDefined()
    expect(rgbToHex(modalBorder!.bg).toLowerCase()).not.toBe(colors.background.toLowerCase())
    expect(fieldBorder).toBeDefined()
    expect(rgbToHex(fieldBorder!.bg).toLowerCase()).toBe(colors.background.toLowerCase())
    const fieldRow = [...lines[row]]
    expect(fieldRow[column - 2]).toBe("🮈")
    const rightEdge = fieldRow.indexOf("▍", column)
    expect(rightEdge).toBeGreaterThan(column + fieldText.length)
    const bottomRow = [row + 1, row + 2].find(index =>
      [...lines[index]].slice(column - 1, rightEdge).join("").match(/^▔+$/),
    )
    expect(bottomRow).toBeDefined()
    const fieldContent = spans[row].spans.find(span => span.text.includes(fieldText))!
    expect(rgbToHex(fieldContent.bg).toLowerCase()).toBe(colors.fieldFocus.toLowerCase())

    for (const targetRow of [row - 1, row + 1, row]) {
      await ui.mockMouse.click(column - 1, targetRow)
      await ui.flush()
      expect(ui.renderer.getCursorState().visible).toBe(true)
      await ui.mockInput.typeText("edge")
      await waitForUpdate(ui, "edge")
      ui.mockInput.pressKey("u", { ctrl: true })
      await waitForUpdate(ui, "Paste the app Client ID")
    }

    await ui.mockMouse.click(column, secretRow - 1)
    await ui.flush()
    expect(ui.renderer.getCursorState().visible).toBe(true)
    await ui.mockInput.typeText("secret-edge")
    await waitForUpdate(ui, "secret-edge")
    expect(ui.captureCharFrame().split("\n")[secretRow]).toContain("secret-edge")

    await ui.mockMouse.click(column, secretRow - 2)
    await ui.mockMouse.click(column, secretRow + 1)
    await ui.flush()
    expect(ui.renderer.getCursorState().visible).toBe(true)
    await ui.mockInput.typeText("-restored")
    await waitForUpdate(ui, "secret-edge-restored")
    expect(ui.captureCharFrame().split("\n")[secretRow]).toContain("secret-edge-restored")

    await ui.mockMouse.click(column + 6, secretRow)
    await ui.mockInput.typeText("!")
    await waitForUpdate(ui, "secret!-edge-restored")
  })
})
