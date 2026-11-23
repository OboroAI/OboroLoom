import { expect, test } from "bun:test"
import { chmod, readFile } from "node:fs/promises"
import { join } from "node:path"
import { runModelProcess } from "../src/model-process"
import { audioRuntime, configuredAudioRuntime } from "../src/audio-runtime"
import { defaultDiscoverySettings } from "../src/constants/discovery"
import { withCleanConfig } from "../test-support/app"
import { configDirectory } from "../src/catalog-files"

test("A registered interpreter is used by its model without overriding an explicit runtime change", async () => {
  await withCleanConfig(async (directory) => {
    const installed = join(directory, "muq-python")
    await Bun.write(installed, "fixture")
    const source = configuredAudioRuntime(defaultDiscoverySettings).python
    await Bun.write(
      join(configDirectory(), "runtimes", "environments.json"),
      JSON.stringify({ muq: { python: installed, sourcePython: source } }),
    )
    expect(
      audioRuntime({ ...defaultDiscoverySettings, model: "muq" }).python,
    ).toBe(installed)
    expect(
      audioRuntime({ ...defaultDiscoverySettings, model: "clap" }).python,
    ).toBe(source)
    expect(
      audioRuntime({
        ...defaultDiscoverySettings,
        model: "muq",
        python: "user-python",
      }).python,
    ).toBe("user-python")
  })
})

test.skipIf(process.platform === "win32")(
  "Cancelling an install stops the installer and its download subprocess",
  async () => {
    await withCleanConfig(async (directory) => {
      const launcher = join(directory, "installer")
      await Bun.write(
        launcher,
        `#!/usr/bin/env node
const { spawn } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const directory = ${JSON.stringify(directory)};
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
writeFileSync(join(directory, 'child.pid'), String(child.pid));
console.log(JSON.stringify({stage:'weights',completed:32,total:64}));
setInterval(() => {}, 1000);
`,
      )
      await chmod(launcher, 0o700)
      const started = Promise.withResolvers<void>()
      const controller = new AbortController()
      const operation = runModelProcess({
        python: configuredAudioRuntime(defaultDiscoverySettings).python,
        args: [
          "environment",
          "--target",
          "muq",
          "--state-dir",
          join(directory, "runtimes"),
          "--python",
          launcher,
        ],
        signal: controller.signal,
        onProgress: () => started.resolve(),
      })
      const outcome = operation.catch((error: unknown) => error)
      await Promise.race([started.promise, operation])
      for (
        let attempt = 0;
        attempt < 200 &&
        !(await Bun.file(join(directory, "child.pid")).exists());
        attempt++
      )
        await Bun.sleep(10)
      const child = Number(await readFile(join(directory, "child.pid"), "utf8"))
      controller.abort()
      expect(await outcome).toHaveProperty("name", "AbortError")
      let alive = true
      for (let attempt = 0; attempt < 100 && alive; attempt++) {
        try {
          process.kill(child, 0)
          await Bun.sleep(10)
        } catch {
          alive = false
        }
      }
      expect(alive).toBe(false)
    })
  },
)
