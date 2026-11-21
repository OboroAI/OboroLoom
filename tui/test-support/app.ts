import { expect } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { testRender } from "@opentui/solid"

export async function withCleanConfig(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "oboro-config-"))
  const { XDG_CONFIG_HOME, OBORO_MUSIC_CATALOG } = process.env
  process.env.XDG_CONFIG_HOME = directory
  delete process.env.OBORO_MUSIC_CATALOG

  try {
    await run(directory)
  } finally {
    if (XDG_CONFIG_HOME === undefined) delete process.env.XDG_CONFIG_HOME
    else process.env.XDG_CONFIG_HOME = XDG_CONFIG_HOME

    if (OBORO_MUSIC_CATALOG === undefined) delete process.env.OBORO_MUSIC_CATALOG
    else process.env.OBORO_MUSIC_CATALOG = OBORO_MUSIC_CATALOG

    await rm(directory, { recursive: true, force: true })
  }
}

export async function waitForUpdate(ui: Awaited<ReturnType<typeof testRender>>, text: string) {
  // The renderer can be idle while filesystem, network or worker I/O is pending.
  const deadline = performance.now() + 4000
  while (performance.now() < deadline) {
    await ui.flush()
    if (ui.captureCharFrame().includes(text)) return

    await Bun.sleep(10)
  }

  expect(ui.captureCharFrame()).toContain(text)
}
