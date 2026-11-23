import { expect } from "bun:test"
import { join } from "node:path"
import type { testRender } from "@opentui/solid"
import { loadMusicCore } from "../src/core"
import { defaultDiscoverySettings } from "../src/constants/discovery"
import { saveDiscoverySettings } from "../src/discovery-settings"
import type { DiscoverySettings } from "../src/types/discovery"

export async function navigationCore(directory: string, language: DiscoverySettings["language"] = "en") {
  await saveDiscoverySettings({ ...defaultDiscoverySettings, listenBrainz: false, language })
  const catalog = join(directory, "catalog.json")
  await Bun.write(catalog, JSON.stringify([
    { id: "first", title: "Evening Signal", artist: "Quiet Lines", genre: "ambient" },
    { id: "second", title: "Morning Signal", artist: "Quiet Lines", genre: "ambient" },
  ]))
  const core = await loadMusicCore(catalog)

  return { ...core, checkProvider: async () => "Connected" }
}

export async function clickText(ui: Awaited<ReturnType<typeof testRender>>, label: string) {
  await ui.flush()
  const lines = ui.captureCharFrame().split("\n")
  const row = lines.findIndex(line => line.includes(label))
  expect(row).toBeGreaterThanOrEqual(0)

  await ui.mockMouse.click(lines[row].indexOf(label), row)
  await ui.flush()
}
