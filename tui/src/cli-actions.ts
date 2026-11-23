import { libraryKinds, ratingNames } from "./constants/search"
import { choice } from "./search-input"
import type { CliValues, Command } from "./types/cli"
import type { MusicCore } from "./types/core"
import { logProgress, print, required } from "./cli/output"
import { search, replay } from "./cli/search"
import { configure, doctor, prepare, selectedModel } from "./cli/settings"

const handlers: Record<string, Command> = {
  search,
  replay,
  configure,
  doctor,
  prepare,
  status({ core, values }) {
    const status = {
      core: "ready",
      catalog: core.catalog,
      tracks: core.library.length,
      path: core.path,
      error: core.error,
    }
    print(
      values.json
        ? status
        : `Music Core ready · Catalog ${status.catalog} · ${status.tracks} tracks · ${status.path}${status.error ? ` · ${status.error}` : ""}`,
      values.json,
    )
    if (core.error) process.exitCode = 1
  },
  async demo({ core, values }) {
    const { connectDemo } = await import("./core")
    const demo = await connectDemo(core.discovery)
    try {
      print({ catalog: demo.path, tracks: demo.library.length }, values.json)
    } finally {
      await demo.close()
    }
  },
  async library({ core, args, values, signal }) {
    const kind = choice(values.kind, libraryKinds, "Library kind")
    print(await core.filter(args.join(" "), signal, kind), values.json)
  },
  async import({ core, args, values, signal }) {
    const next = await core.import(
      required(args[0], "Import needs a folder or JSON path."),
      signal,
    )
    try {
      print(
        {
          catalog: next.path,
          tracks: next.library.length,
          ...next.importSummary,
        },
        values.json,
      )
    } finally {
      await next.close()
    }
  },
  async index({ core, values, signal }) {
    print(
      await core.index(
        signal,
        values.progress ? logProgress : undefined,
        selectedModel(values.model),
      ),
      values.json,
    )
  },
  async history({ core, values }) {
    print(await core.history.list(), values.json)
  },
  async likes({ core, values }) {
    print(await core.history.likes(), values.json)
  },
  async rate({ core, args, values }) {
    const [searchId, trackId, rating] = args
    if (!searchId || !trackId || !rating)
      throw new Error("Supply search-id, track-id and rating.")
    if (rating === "remove")
      await core.history.removeRating({ searchId, trackId })
    else
      await core.history.rate({
        searchId,
        trackId,
        rating: choice(rating, ratingNames, "Rating")!,
      })
    print({ searchId, trackId, rating }, values.json)
  },
  async queue({ core, values, signal }) {
    print(
      await core.queue(
        required(values.track, "Supply --track."),
        values.queued,
        undefined,
        signal,
      ),
      values.json,
    )
  },
  async path({ core, args, values, signal }) {
    const origin = required(args[0], "Supply origin track ID.")
    const destination = required(args[1], "Supply destination track ID.")
    const model = selectedModel(values.model) ?? core.discovery.settings.model
    print(
      await core.sonicPath(
        origin,
        destination,
        Number(values.steps ?? 4),
        model,
        signal,
      ),
      values.json,
    )
  },
  async details({ core, values, signal }) {
    const id = required(values.track, "Supply --track.")
    const track =
      core.library.find((item) => item.id === id) ??
      (await core.history.list())
        .flatMap((entry) => entry.results)
        .find((item) => item.id === id)
    if (!track) throw new Error("Unknown track.")
    print(await core.enrich(track, signal), values.json)
  },
  async provider({ core, args, values, signal }) {
    print(
      await core.checkProvider(
        required(args[0], "Supply a provider ID."),
        signal,
      ),
      values.json,
    )
  },
}

export function cliAction(
  command: string,
  args: string[],
  values: CliValues,
  core: MusicCore,
  signal: AbortSignal,
) {
  return handlers[command]({ args, values, core, signal })
}
