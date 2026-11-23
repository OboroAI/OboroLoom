#!/usr/bin/env bun
import { parseArgs } from "node:util"
import { version } from "./constants/app"
import { cliOptions, commands, help } from "./constants/cli"
import { errorMessage } from "./format"

async function main() {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    allowPositionals: true,
    options: cliOptions,
  })

  const [command = "tui", ...args] = positionals
  if (values.help || command === "help") return process.stdout.write(help)
  if (values.version) return console.log(version)
  if (!commands.includes(command))
    throw new Error(`Unknown command: ${command}. See --help.`)
  if (values.catalog !== undefined && !values.catalog.trim())
    throw new Error("--catalog needs a file path.")
  if (command === "tui" && (args.length || values.json))
    throw new Error("Unexpected arguments for tui. See --help.")
  if (command === "tui" && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    throw new Error(
      "The TUI needs an interactive terminal. See --help for CLI commands.",
    )
  }

  const { loadMusicCore } = await import("./core")
  const core = await loadMusicCore(values.catalog)
  if (command === "tui") {
    await import("@opentui/solid/preload")
    const { runTui } = await import("./tui")
    return runTui(core)
  }

  const controller = new AbortController()
  const cancel = () => controller.abort()
  process.once("SIGINT", cancel)
  try {
    const { cliAction } = await import("./cli-actions")
    await cliAction(command, args, values, core, controller.signal)
  } finally {
    process.off("SIGINT", cancel)
    await core.close()
  }
}

try {
  await main()
} catch (error) {
  console.error(`oboro-loom: ${errorMessage(error)}`)
  process.exitCode = 1
}
