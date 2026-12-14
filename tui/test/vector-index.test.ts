import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { chmod, copyFile } from "node:fs/promises"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { createVectorIndex } from "../../src/library/vector-index.mjs"
import { saveDiscoverySettings } from "../src/discovery-settings"
import { withCleanConfig } from "../test-support/app"
import { runTestCli } from "../test-support/cli"

test.skipIf(process.platform === "win32")(
  "a new CLI process uses the closed WAL index for a clip search",
  async () => {
    await withCleanConfig(async (directory) => {
      const python = join(directory, "analyzer")
      const modelCache = join(directory, "weights")
      await copyFile(
        new URL("../test-support/analyzer.mjs", import.meta.url),
        python,
      )
      await chmod(python, 0o700)
      await Bun.write(join(modelCache, "clap"), "")
      await saveDiscoverySettings({
        python,
        modelCache,
        model: "clap",
        depth: "fast",
        listenBrainz: false,
      })

      await runTestCli(directory, "demo")
      const built = await runTestCli(directory, "index")
      expect(built).toMatchObject({ indexed: 3, failed: 0 })
      const result = await runTestCli(
        directory,
        "search",
        "--track",
        "demo:tide",
        "--start",
        "0:03",
        "--end",
        "0:07",
      )
      expect(result.stats.indexCoverage).toEqual({ indexed: 3, total: 3 })
      expect(result.results).toHaveLength(2)
    })
  },
)

test("reading never creates a missing index or upgrades an unknown schema", async () => {
  await withCleanConfig(async (directory) => {
    const path = join(directory, "vectors-v1.sqlite")
    const index = createVectorIndex(directory)
    expect(await index.entries({}, "clap")).toEqual([])
    expect(existsSync(path)).toBe(false)

    const writer = new DatabaseSync(path)
    try {
      writer.exec("PRAGMA journal_mode=WAL")
      writer.exec("PRAGMA user_version=42")
    } finally {
      writer.close()
    }
    await expect(index.entries({}, "clap")).rejects.toThrow(
      "Unsupported vector index version",
    )
  })
})
