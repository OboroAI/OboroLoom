import { afterEach, beforeEach, expect, spyOn, test } from "bun:test"
import { stat } from "node:fs/promises"
import { join } from "node:path"
import { testRender } from "@opentui/solid"
import { colors } from "../src/constants/tui"
import { loadMusicCore } from "../src/core"
import { App } from "../src/tui"
import { waitForUpdate, withCleanConfig } from "../test-support/app"
import { providerIndicatorColor, waitForProviderIndicator } from "../test-support/providers"

function mockNetwork(input: Parameters<typeof fetch>[0]) {
  const url = new URL(String(input))
  if (url.hostname === "api.listenbrainz.org") return Promise.resolve(Response.json([]))
  if (url.hostname === "accounts.spotify.com") return Promise.resolve(Response.json({ access_token: "fixture-token", expires_in: 600 }))
  if (url.hostname === "api.spotify.com") return Promise.resolve(Response.json({ tracks: { items: [] } }))
  if (url.hostname === "api.deezer.com") return Promise.resolve(Response.json({ data: [] }))

  return Promise.reject(new Error("Unexpected test request"))
}

let requests: ReturnType<typeof spyOn<typeof globalThis, "fetch">>

beforeEach(() => {
  requests = spyOn(globalThis, "fetch").mockImplementation(Object.assign(mockNetwork, { preconnect: fetch.preconnect }))
})
afterEach(() => requests.mockRestore())

test("Startup checks public providers and the catalog before opening Providers, even when disabled", async () => {
  await withCleanConfig(async () => {
    const loaded = await loadMusicCore()
    const core = { ...loaded, providerStatus: loaded.providerStatus.map(source => ({ ...source, enabled: false, configured: true })) }
    const check = spyOn(core, "checkProvider").mockResolvedValue("Connected")
    const catalog = spyOn(core, "inspectCatalog").mockResolvedValue({ catalog: "missing", count: 0 })
    await using ui = await testRender(() => <App core={core} />, { width: 210, height: 48 })

    await ui.waitFor(() => check.mock.calls.length === 3 && catalog.mock.calls.length === 1)
    expect(check.mock.calls.map(([id]) => id).sort()).toEqual(["deezer", "listenbrainz", "open-audio"])
    expect(check.mock.calls.every(([, , options]) => options?.allowDisabled)).toBe(true)
    await waitForUpdate(ui, "Search tracks")

    ui.mockInput.pressKey("5")
    await waitForProviderIndicator(ui, "Deezer", colors.success)
    await waitForProviderIndicator(ui, "Open audio", colors.success)
    expect(providerIndicatorColor(ui, "Spotify")).toBe(colors.error.toLowerCase())
    expect(providerIndicatorColor(ui, "Local tracks")).toBe(colors.error.toLowerCase())
    const frame = ui.captureCharFrame()
    expect(frame).toMatch(/Deezer +Off +●/)
    expect(frame).not.toMatch(/Available|Connected|Checked|Not checked|Needs setup|Configure before testing/)

    ui.mockInput.pressKey("1")
    ui.mockInput.pressKey("5")
    await ui.flush()
    expect(check).toHaveBeenCalledTimes(3)
    expect(catalog).toHaveBeenCalledTimes(1)
  })
})

test("Independent inline checks can be cancelled and toggles abort a pending probe", async () => {
  const signals: AbortSignal[] = []
  requests.mockImplementation(Object.assign((input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    if (new URL(String(input)).hostname !== "api.listenbrainz.org") return mockNetwork(input)

    const signal = init!.signal!
    signals.push(signal)
    return new Promise<Response>((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true })
    })
  }, { preconnect: fetch.preconnect }))

  await withCleanConfig(async () => {
    const core = await loadMusicCore()
    await using ui = await testRender(() => <App core={core} />, { width: 164, height: 40 })
    ui.mockInput.pressKey("5")
    await waitForUpdate(ui, "Cancel test")
    expect(signals).toHaveLength(1)
    for (let index = 0; index < 3; index++) ui.mockInput.pressArrow("down")
    ui.mockInput.pressKey("t")
    await waitForProviderIndicator(ui, "Deezer", colors.success)
    expect(ui.captureCharFrame()).toMatch(/Deezer +Off/)
    expect(ui.captureCharFrame()).toContain("Cancel test")

    for (let index = 0; index < 3; index++) ui.mockInput.pressArrow("up")
    ui.mockInput.pressKey("t")
    await waitForUpdate(ui, /^(?![\s\S]*Cancel test)/)
    expect(providerIndicatorColor(ui, "ListenBrainz")).toBe(colors.error.toLowerCase())
    expect(signals[0].aborted).toBe(true)
    ui.mockInput.pressKey("t")
    await waitForUpdate(ui, "Cancel test")
    ui.mockInput.pressKey("l")
    await waitForUpdate(ui, /ListenBrainz +Off/)
    expect(signals[1].aborted).toBe(true)
    expect(ui.captureCharFrame()).not.toContain("Disable · ListenBrainz")
  })
})

test("Providers keeps tests visible, shows health and supports catalog forms by mouse and keyboard", async () => {
  await withCleanConfig(async directory => {
    const catalog = join(directory, "catalog.json")
    await Bun.write(catalog, JSON.stringify([{ id: "local", title: "Local Tape", artist: "Signal" }]))
    const core = await loadMusicCore()
    await using ui = await testRender(() => <App core={core} />, { width: 240, height: 48, useMouse: true })

    ui.mockInput.pressKey("5")
    await waitForProviderIndicator(ui, "ListenBrainz", colors.success)
    await waitForUpdate(ui, /^(?![\s\S]*Cancel test)/)
    const frame = ui.captureCharFrame()
    expect(frame).toMatch(/ListenBrainz +On.*Local tracks +Catalog.*Spotify +Off.*Deezer +Off/)
    expect(frame).toMatch(/Last\.fm +Off.*AcoustID +Off.*Navidrome +Off.*Open audio +Off/)
    expect(frame.match(/Test connection/g)).toHaveLength(7)
    expect(frame).toContain("Check catalog")
    expect(frame).not.toContain("Configure before testing")
    expect(providerIndicatorColor(ui, "Local tracks")).toBe(colors.error.toLowerCase())

    const lines = frame.split("\n")
    const row = lines.findIndex(line => line.includes("Connect catalog"))
    await ui.mockMouse.click(lines[row].indexOf("Connect catalog"), row)
    await waitForUpdate(ui, "JSON path")
    const tabRow = lines.findIndex(line => line.includes("Settings"))
    await ui.mockMouse.click(lines[tabRow].indexOf("Settings"), tabRow)
    await waitForUpdate(ui, "JSON path")

    await ui.mockInput.typeText(catalog)
    ui.mockInput.pressTab()
    ui.mockInput.pressTab()
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Help")
    expect((await loadMusicCore()).catalog).toBe("missing")

    ui.mockInput.pressKey("e")
    await waitForUpdate(ui, "JSON path")
    await ui.mockInput.typeText(catalog)
    ui.mockInput.pressEnter()
    await waitForProviderIndicator(ui, "Local tracks", colors.success)
    expect((await loadMusicCore()).library[0]?.title).toBe("Local Tape")

    const calls = requests.mock.calls.length
    ui.mockInput.pressKey("1")
    ui.mockInput.pressKey("5")
    await waitForProviderIndicator(ui, "Local tracks", colors.success)
    expect(requests.mock.calls.length).toBe(calls)

    await Bun.write(catalog, "[]")
    ui.mockInput.pressKey("t")
    await waitForProviderIndicator(ui, "Local tracks", colors.error)
    await waitForUpdate(ui, /^(?![\s\S]*Cancel test)/)
    await Bun.write(catalog, "{")
    ui.mockInput.pressKey("t")
    await waitForUpdate(ui, /^(?![\s\S]*Cancel test)/)
    expect(providerIndicatorColor(ui, "Local tracks")).toBe(colors.error.toLowerCase())
    expect(ui.captureCharFrame()).not.toMatch(/invalid JSON|Check failed/)
  })
})

test("First setup enables Spotify; later edits and checks preserve its disabled state and secrets", async () => {
  await withCleanConfig(async directory => {
    const path = join(directory, "providers.json")
    const openAudio = { enabled: false, manifest: "assets/approved.json" }
    await Bun.write(path, JSON.stringify({ openAudio, spotify: { clientId: "fixture-client", custom: "keep" } }))
    process.env.OBORO_PROVIDERS_FILE = path
    const core = await loadMusicCore()
    await using ui = await testRender(() => <App core={core} />, { width: 164, height: 40 })

    ui.mockInput.pressKey("5")
    await waitForProviderIndicator(ui, "ListenBrainz", colors.success)
    ui.mockInput.pressArrow("down")
    ui.mockInput.pressArrow("down")
    ui.mockInput.pressKey("e")
    await waitForUpdate(ui, "Save and enable")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, "Required field · Client Secret")
    await ui.mockInput.pasteBracketedText("fixture-secret")
    await waitForUpdate(ui, "••••••••••••••")
    expect(ui.captureCharFrame()).not.toContain("fixture-secret")
    ui.mockInput.pressTab()
    await ui.mockInput.typeText("us")
    ui.mockInput.pressEnter()
    await waitForProviderIndicator(ui, "Spotify", colors.success)
    expect(ui.captureCharFrame()).toMatch(/Spotify +On/)

    ui.mockInput.pressKey("l")
    await waitForUpdate(ui, /Spotify +Off/)
    expect(ui.captureCharFrame()).not.toContain("Disable · Spotify")
    const saved = await Bun.file(path).text()
    const before = requests.mock.calls.length
    ui.mockInput.pressKey("t")
    await waitForProviderIndicator(ui, "Spotify", colors.success)
    await ui.waitFor(() => requests.mock.calls.length === before + 2)
    expect(await Bun.file(path).text()).toBe(saved)
    expect(ui.captureCharFrame()).toMatch(/Spotify +Off/)

    ui.mockInput.pressKey("e")
    await waitForUpdate(ui, "Saved · leave blank to keep")
    expect(ui.captureCharFrame()).toContain("Save settings")
    expect(ui.captureCharFrame()).not.toContain("fixture-secret")
    ui.mockInput.pressTab()
    ui.mockInput.pressTab()
    ui.mockInput.pressKey("u", { ctrl: true })
    await ui.mockInput.typeText("gb")
    ui.mockInput.pressEnter()
    await waitForProviderIndicator(ui, "Spotify", colors.success)
    expect(ui.captureCharFrame()).toMatch(/Spotify +Off/)

    expect(await Bun.file(path).json()).toEqual({
      openAudio,
      spotify: { clientId: "fixture-client", clientSecret: "fixture-secret", market: "GB", custom: "keep", enabled: false },
    })
    if (process.platform !== "win32") expect((await stat(path)).mode & 0o777).toBe(0o600)
    const auth = requests.mock.calls.find(([input]) => new URL(String(input)).hostname === "accounts.spotify.com")!
    expect(new Headers(auth[1]?.headers).get("authorization")).toBe("Basic " + btoa("fixture-client:fixture-secret"))
  })
})

test("Empty Open audio setup enables the built-in collection even when its probe fails", async () => {
  await withCleanConfig(async directory => {
    const core = await loadMusicCore()
    await using ui = await testRender(() => <App core={core} />, { width: 164, height: 44 })
    ui.mockInput.pressKey("5")
    for (let index = 0; index < 7; index++) ui.mockInput.pressArrow("down")
    ui.mockInput.pressKey("e")
    await waitForUpdate(ui, "Save and enable")
    ui.mockInput.pressEnter()
    await waitForUpdate(ui, /Open audio +On +●/)
    await waitForUpdate(ui, /^(?![\s\S]*Cancel test)/)
    expect(providerIndicatorColor(ui, "Open audio")).toBe(colors.error.toLowerCase())
    expect(ui.captureCharFrame()).toMatch(/Open audio +On/)
    expect(ui.captureCharFrame()).not.toContain("Save and enable")
    expect((await Bun.file(join(directory, "oboro-loom", "providers.json")).json()).openAudio).toEqual({ enabled: true })
  })
})

test("Provider edits respect file precedence and preserve broken JSON for repair", async () => {
  await withCleanConfig(async directory => {
    const defaults = join(directory, "oboro-loom", "providers.json")
    const env = join(directory, "environment.json")
    const explicit = join(directory, "explicit.json")
    const core = await loadMusicCore()
    await core.configureProvider("deezer", { enabled: true })
    expect(await Bun.file(defaults).json()).toEqual({ deezer: { enabled: true } })

    await Bun.write(env, JSON.stringify({ deezer: { enabled: false } }))
    await Bun.write(explicit, "{}")
    process.env.OBORO_PROVIDERS_FILE = env
    const next = await core.configure({ providerFile: explicit })
    await next.configureProvider("open-audio", { enabled: true })
    expect(await Bun.file(explicit).json()).toEqual({ openAudio: { enabled: true } })
    expect(await Bun.file(env).json()).toEqual({ deezer: { enabled: false } })

    await Bun.write(explicit, "{")
    const broken = await loadMusicCore()
    expect(broken.providerError).toContain("Invalid JSON")
    await expect(broken.configureProvider("deezer", { enabled: true })).rejects.toThrow("Invalid JSON")
    await Bun.write(explicit, "{}")
    const editable = await loadMusicCore()
    await Bun.write(explicit, "{")
    await using ui = await testRender(() => <App core={editable} />, { width: 164, height: 40 })
    ui.mockInput.pressKey("5")
    for (let count = 0; count < 3; count++) ui.mockInput.pressArrow("down")
    ui.mockInput.pressKey("l")
    await waitForUpdate(ui, "Invalid JSON")
    expect(ui.captureCharFrame()).toMatch(/Deezer +Off/)
    expect(ui.captureCharFrame()).toContain("Help")
    expect(await Bun.file(explicit).text()).toBe("{")
  })
})
