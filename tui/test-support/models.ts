import type { AcousticModel } from "../src/types/discovery"
import { expect } from "bun:test"
import type { testRender } from "@opentui/solid"
import type {
  ModelAvailability,
  ModelAvailabilityRecords,
} from "../src/types/models"

export function memoryModelAvailability(): ModelAvailability {
  const records: ModelAvailabilityRecords = {}
  const listeners = new Set<(model: AcousticModel) => void>()

  return {
    key: "test-runtime",
    get: (model) => records[model],
    async update(model, patch) {
      records[model] = {
        available: false,
        downloaded: false,
        ...records[model],
        ...patch,
      }
      for (const listener of listeners) listener(model)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export async function clickModelAction(
  ui: Awaited<ReturnType<typeof testRender>>,
  model: AcousticModel,
  label: string,
) {
  await ui.flush()
  const card = ui.renderer.root.findDescendantById(`model-${model}`)!
  const lines = ui.captureCharFrame().split("\n")
  const row = lines.findIndex(
    (line, index) =>
      index >= card.y &&
      index < card.y + card.height &&
      line.slice(card.x, card.x + card.width).includes(label),
  )
  expect(row).toBeGreaterThanOrEqual(0)

  await ui.mockMouse.click(
    Bun.stringWidth(lines[row].slice(0, lines[row].indexOf(label, card.x))),
    row,
  )
  await ui.flush()
}
