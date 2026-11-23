import { expect } from "bun:test"
import { rgbToHex } from "@opentui/core"
import type { testRender } from "@opentui/solid"

export function providerIndicatorColor(ui: Awaited<ReturnType<typeof testRender>>, title: string) {
  const line = ui.captureSpans().lines.find(line => line.spans.some(span => span.text.includes(title)))
  if (!line) return undefined

  const titleIndex = line.spans.findIndex(span => span.text.includes(title))
  const indicator = line.spans.slice(titleIndex + 1).find(span => span.text.includes("●"))

  return indicator && rgbToHex(indicator.fg).toLowerCase()
}

export async function waitForProviderIndicator(ui: Awaited<ReturnType<typeof testRender>>, title: string, color: string) {
  const deadline = performance.now() + 4000
  while (performance.now() < deadline) {
    await ui.flush()
    if (providerIndicatorColor(ui, title) === color.toLowerCase()) return

    await Bun.sleep(10)
  }

  expect(providerIndicatorColor(ui, title)).toBe(color.toLowerCase())
}
