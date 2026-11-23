import { buildRequest } from "../search-input"
import { singleLine } from "../format"
import type { CommandContext } from "../types/cli"
import type { SearchRequest } from "../types/search"
import { print, logProgress } from "./output"

async function execute(ctx: CommandContext, input: SearchRequest) {
  const { core, values, signal } = ctx
  const response = await core.search({
    ...input,
    signal,
    onProgress: values.progress ? logProgress : undefined,
  })
  if (values.json) return print(response, true)
  if (!response.results.length) console.log("No tracks found.")
  for (const track of response.results)
    console.log(singleLine(`${track.title} — ${track.artist} [${track.id}]`))
  if (
    response.query?.normalizedText &&
    response.query.normalizedText !== input.text
  ) {
    console.error(singleLine(`Model input · ${response.query.normalizedText}`))
  }
  for (const warning of response.warnings) console.error(singleLine(warning))
}

export function search(ctx: CommandContext) {
  const { core, args, values } = ctx
  if (
    core.catalog !== "ready" &&
    !core.providerStatus.some((provider) => provider.enabled)
  ) {
    throw new Error(
      core.error ||
        "Connect a library in Settings or enable a Discovery provider.",
    )
  }

  const track = core.library.find((item) => item.id === values.track)
  const request = buildRequest(
    args.join(" "),
    { ...values, vocals: values.instrumental ? "instrumental" : values.vocals },
    track?.duration,
  )
  return execute(ctx, {
    ...request,
    hideSeen: values["hide-seen"],
    hideKnown: values["hide-known"],
    hideLibrary: values["hide-library"],
    excludeIdentities: values.exclude,
  })
}

export async function replay(ctx: CommandContext) {
  const entry = (await ctx.core.history.list()).find(
    (item) => item.id === ctx.args[0],
  )
  if (!entry) throw new Error("Unknown search ID. See history.")
  return execute(ctx, entry.request)
}
