import { version } from "../../package.json"

export const commands = ["tui", "search", "status", "library", "import", "demo", "index", "history", "likes", "rate", "replay",
  "queue", "path", "provider", "details", "configure", "doctor", "prepare"]

const string = { type: "string" } as const
const boolean = { type: "boolean" } as const
export const cliOptions = {
  catalog: string, json: boolean, track: string, start: string, end: string,
  steps: string, depth: string, model: string, diversity: string, genre: string, tempo: string, mood: string,
  instrument: string, vocals: string, instrumental: boolean, kind: string, progress: boolean,
  "hide-seen": boolean, "hide-known": boolean, "hide-library": boolean, exclude: { type: "string", multiple: true },
  queued: { type: "string", multiple: true }, "providers-file": string, language: string, device: string,
  "listenbrainz": string, help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" },
} as const

export const help = `oboro-music ${version} · Discovery and library

  oboro-music [tui] [--catalog <file>]
  oboro-music status [--json]
  oboro-music search ambient [--json]
  oboro-music search --track <library-id> [--start <time> --end <time>] [--model clap]
  oboro-music library [words] [--kind track|album|artist]
  oboro-music import <folder-or-json> [--catalog <destination.json>]
  oboro-music demo                       Generate and connect a local demo library
  oboro-music index [--model <audio-model>] [--progress]
  oboro-music history | likes
  oboro-music rate <search-id> <track-id> like|dislike|known|remove
  oboro-music replay <search-id>
  oboro-music queue --track <id> [--queued <queued-id> ...]
  oboro-music path <from-id> <to-id> [--steps 4] [--model clap]
  oboro-music details --track <library-id>
  oboro-music provider <provider-id>
  oboro-music configure [--language ru|en] [--listenbrainz on|off] [--providers-file <path>]
                        [--model <id>] [--device cpu|mps] [--depth fast|balanced|deep]
  oboro-music doctor [--model <id>] | prepare <model|translator>

Search options
  --start, --end       Seconds or MM:SS, 1–120 seconds per fragment
  --model             metadata, clap, music-clap, mert, mert-mixed, muq or hybrid
  --depth             fast, balanced or deep
  --genre, --mood, --instrument <description>
  --tempo             slow, moderate or fast
  --vocals            vocals or instrumental (--instrumental selects the latter)
  --diversity         close, balanced or explore
  --hide-seen         Exclude results seen within the last 30 days
  --hide-known        Exclude tracks marked as known
  --hide-library      Look for external discoveries outside the local library
  --exclude <id>      Exclude a ranking identity (repeatable)
  --progress          Report progress to stderr
  --json              Print machine-readable output
  --catalog <file>    Override the saved local library (or set OBORO_MUSIC_CATALOG)
  -h, --help          Show help
  -v, --version       Print version
`
