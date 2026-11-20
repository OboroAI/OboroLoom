#!/usr/bin/env bun
import { parseArgs } from "node:util"
import { version } from "../package.json"

const help = `oboro-music ${version} · An interactive terminal client for Music Core

Usage
  oboro-music [tui] [--catalog <file>]     Open the terminal interface
  oboro-music search <query> [--json]    Find tracks by title, artist, album or genre
  oboro-music status [--json]            Show the Music Core and catalog status
  oboro-music --help                     Show this help
  oboro-music --version                  Print the version

Options
  --catalog <file>  Use a local JSON catalog (or set OBORO_MUSIC_CATALOG)
  --json            Print machine-readable search results or status
  -h, --help        Show help
  -v, --version     Print the version

The default catalog is $XDG_CONFIG_HOME/oboro-music/catalog.json
or ~/.config/oboro-music/catalog.json.
`

async function main() {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    allowPositionals: true,
    options: {
      catalog: { type: "string" },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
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
  if (!["tui", "search", "status"].includes(command)) throw new Error(`Unknown command: ${command}. See --help.`)
  if (command !== "search" && args.length) throw new Error(`Unexpected arguments for ${command}. See --help.`)
  if (command === "tui" && values.json) throw new Error("--json is available with search and status.")
  if (command === "tui" && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    throw new Error("The TUI needs an interactive terminal. See --help for CLI commands.")
  }
  const query = args.join(" ").trim()
  if (command === "search" && !query) throw new Error("Supply a search query. See --help.")
  if (values.catalog !== undefined && !values.catalog.trim()) throw new Error("--catalog needs a file path.")

  const { loadMusicCore, singleLine } = await import("./core")
  const core = await loadMusicCore(values.catalog)
  if (command === "tui") {
    await import("@opentui/solid/preload")
    const { runTui } = await import("./tui")
    await runTui(core)
    return
  }
  if (command === "status") {
    const status = { core: "ready", catalog: core.catalog, tracks: core.library.length, path: core.path, error: core.error }
    console.log(values.json ? JSON.stringify(status) :
      `Music Core ready · Catalog ${status.catalog} · ${status.tracks} tracks\n${singleLine(status.path)}${status.error ? `\n${status.error}` : ""}`)
    if (core.error) process.exitCode = 1
    return
  }
  if (core.error) throw new Error(core.error)
  if (core.catalog === "missing") throw new Error("Set up a catalog with --catalog <file> or OBORO_MUSIC_CATALOG.")
  const response = await core.search({ text: query })
  if (values.json) {
    console.log(JSON.stringify(response))
    return
  }
  if (response.results.length === 0) console.log("No tracks found.")
  for (const track of response.results) console.log(`${singleLine(track.title)} — ${singleLine(track.artist)}`)
  for (const warning of response.warnings) console.error(singleLine(warning))
}

try {
  await main()
} catch (error) {
  console.error(`oboro-music: ${Bun.stripANSI(error instanceof Error ? error.message : String(error)).replace(/\p{Cc}+/gu, " ")}`)
  process.exitCode = 1
}
