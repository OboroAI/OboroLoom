#!/usr/bin/env bun
import { parseArgs } from "node:util"
import { version } from "../package.json"
import { cliOptions, commands, help } from "./constants/cli"
import { errorText, singleLine } from "./format"
import type { MusicCore } from "./types/core"

function printStatus(core: MusicCore, json: boolean | undefined) {
  const status = { core: "ready", catalog: core.catalog, tracks: core.library.length, path: core.path, error: core.error }

  if (json) {
    console.log(JSON.stringify(status))
  } else {
    const details = status.error ? `\n${status.error}` : ""
    console.log(`Music Core ready · Catalog ${status.catalog} · ${status.tracks} tracks\n${singleLine(status.path)}${details}`)
  }

  if (core.error) process.exitCode = 1
}

async function printSearch(core: MusicCore, query: string, json: boolean | undefined) {
  if (!core.discovery.settings.listenBrainz) {
    if (core.error) throw new Error(core.error)
    if (core.catalog === "missing") throw new Error("Add a catalog in Settings or enable ListenBrainz in Providers.")
  }

  const response = await core.search({ text: query })

  if (json) {
    console.log(JSON.stringify(response))
    return
  }

  if (response.results.length === 0) console.log("No tracks found.")
  for (const track of response.results) console.log(`${singleLine(track.title)} — ${singleLine(track.artist)}`)

  for (const warning of response.warnings) console.error(singleLine(warning))
}

async function main() {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    allowPositionals: true,
    options: cliOptions,
  })
  const [command = "tui", ...args] = positionals

  if (values.help || command === "help") {
    process.stdout.write(help)
    return
  }

  if (values.version) {
    console.log(version)
    return
  }

  if (!commands.includes(command)) throw new Error(`Unknown command: ${command}. See --help.`)
  if (command !== "search" && args.length) throw new Error(`Unexpected arguments for ${command}. See --help.`)

  if (command === "tui" && values.json) throw new Error("--json is available with search and status.")
  if (command === "tui" && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    throw new Error("The TUI needs an interactive terminal. See --help for CLI commands.")
  }

  const query = args.join(" ").trim()
  if (command === "search" && !query) throw new Error("Supply a search query. See --help.")

  if (values.catalog !== undefined && !values.catalog.trim()) throw new Error("--catalog needs a file path.")

  const { loadMusicCore } = await import("./core")
  const core = await loadMusicCore(values.catalog)

  if (command === "tui") {
    await import("@opentui/solid/preload")
    const { runTui } = await import("./tui")
    await runTui(core)
    return
  }

  if (command === "status") {
    printStatus(core, values.json)
    return
  }

  try {
    await printSearch(core, query, values.json)
  } finally {
    await core.close()
  }
}

try {
  await main()
} catch (error) {
  const message = Bun.stripANSI(errorText(error)).replace(/\p{Cc}+/gu, " ")
  console.error(`oboro-music: ${message}`)
  process.exitCode = 1
}
