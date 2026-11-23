import {
  modelChoices,
  searchDepths,
  languageChoices,
  providerSwitchChoices,
} from "../constants/discovery"
import { audioDevice } from "../discovery-settings"
import { prepareWeights, verifyLocalAnalyzer } from "../audio-setup"
import { resolveEnteredPath } from "../catalog-files"
import { choice } from "../search-input"
import type { CommandContext } from "../types/cli"
import type { DiscoverySettings } from "../types/discovery"
import { print, required } from "./output"

export const selectedModel = (input?: string) =>
  choice(
    input,
    modelChoices.map((item) => item.id),
    "Model",
  )

export async function configure({ core, values }: CommandContext) {
  const patch: Partial<DiscoverySettings> = {}
  if (values.model) patch.model = selectedModel(values.model)
  if (values.depth) patch.depth = choice(values.depth, searchDepths, "Depth")
  if (values.language)
    patch.language = choice(values.language, languageChoices, "Language")
  if (values.device) patch.device = audioDevice(values.device)
  const path = values["providers-file"]
  if (path !== undefined)
    patch.providerFile = path ? resolveEnteredPath(path) : undefined
  if (values.listenbrainz)
    patch.listenBrainz =
      choice(values.listenbrainz, providerSwitchChoices, "ListenBrainz") ===
      "on"
  const next = await core.configure(patch)
  try {
    print(next.discovery.settings, values.json)
  } finally {
    await next.close()
  }
}

export async function doctor({ core, values, signal }: CommandContext) {
  const model = selectedModel(values.model) ?? core.discovery.settings.model
  if (model === "metadata")
    return print(
      "Metadata mode ready. Choose an audio model with --model to check the decoder and weights.",
      values.json,
    )
  print(
    await verifyLocalAnalyzer(
      { ...core.discovery.settings, model },
      model,
      signal,
    ),
    values.json,
  )
}

export async function prepare({ args, core, values, signal }: CommandContext) {
  const target = choice(
    required(args[0], "Supply a model or translator."),
    ["translator", ...modelChoices.map((item) => item.id)] as const,
    "Weights",
  )
  if (!target || target === "metadata")
    throw new Error("Metadata mode needs no weights.")
  const settings = {
    ...core.discovery.settings,
    model: target === "translator" ? ("clap" as const) : target,
  }
  print(await prepareWeights(settings, target, signal), values.json)
}
