import { version } from "../../package.json"

export const commands = ["tui", "search", "status"]

export const cliOptions = {
  catalog: { type: "string" },
  json: { type: "boolean" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} as const

export const help = `oboro-music ${version} · An interactive terminal client for Music Core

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
