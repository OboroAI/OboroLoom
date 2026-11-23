import { expect } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { testRender } from "@opentui/solid"

export async function withCleanConfig(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "oboro-config-"))
  const { XDG_CONFIG_HOME, OBORO_LOOM_CATALOG, OBORO_PROVIDERS_FILE } = process.env
  process.env.XDG_CONFIG_HOME = directory
  delete process.env.OBORO_LOOM_CATALOG
  delete process.env.OBORO_PROVIDERS_FILE

  try {
    await run(directory)
  } finally {
    if (XDG_CONFIG_HOME === undefined) delete process.env.XDG_CONFIG_HOME
    else process.env.XDG_CONFIG_HOME = XDG_CONFIG_HOME

    if (OBORO_LOOM_CATALOG === undefined) delete process.env.OBORO_LOOM_CATALOG
    else process.env.OBORO_LOOM_CATALOG = OBORO_LOOM_CATALOG

    if (OBORO_PROVIDERS_FILE === undefined) delete process.env.OBORO_PROVIDERS_FILE
    else process.env.OBORO_PROVIDERS_FILE = OBORO_PROVIDERS_FILE

    await rm(directory, { recursive: true, force: true })
  }
}

export async function waitForUpdate(ui: Awaited<ReturnType<typeof testRender>>, text: string | RegExp) {
  // The renderer can be idle while filesystem, network or worker I/O is pending.
  const deadline = performance.now() + 4000
  while (performance.now() < deadline) {
    await ui.flush()
    const frame = ui.captureCharFrame()
    if (typeof text === "string" ? frame.includes(text) : text.test(frame)) return

    await Bun.sleep(10)
  }

  const frame = ui.captureCharFrame()
  if (typeof text === "string") expect(frame).toContain(text)
  else expect(frame).toMatch(text)
}
