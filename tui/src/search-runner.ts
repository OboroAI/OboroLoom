import { randomUUID } from "node:crypto"
import { recordingExclusionKeys } from "../../src/providers/recording-identity.mjs"
import { composeDescription } from "./search-input"
import type { LocalTracks, SearchResponse } from "./types/core"
import type { AcousticModel, DiscoverySettings } from "./types/discovery"
import type { History, Search, SearchRequest } from "./types/search"

function snapshot(input: SearchRequest, settings: DiscoverySettings) {
  return {
    ...input,
    model: input.model ?? settings.model,
    depth: input.depth ?? settings.depth,
    hideSeen: input.hideSeen ?? settings.hideSeen,
    hideKnown: input.hideKnown ?? settings.hideKnown,
    hideLibrary: input.hideLibrary ?? settings.hideLibrary,
  }
}

function effectiveModel(
  request: SearchRequest,
  hasAudio: boolean,
  requireAudio: boolean,
): AcousticModel | undefined {
  const { model } = request
  const acoustic =
    model &&
    model !== "metadata" &&
    (hasAudio || requireAudio || request.referenceId)
  if (request.fragment && !acoustic)
    throw new Error(
      "Choose an audio model in Models & Modes or with --model to search a fragment.",
    )
  if (
    !request.referenceId &&
    ["mert", "mert-mixed", "hybrid"].includes(model ?? "")
  )
    throw new Error("This model needs a reference track.")
  return acoustic ? model : undefined
}

async function exclusions(
  input: SearchRequest,
  tracks: LocalTracks,
  history: History,
) {
  const excluded = new Set([
    ...(input.excludeIdentities ?? []),
    ...(await history.exclusions(input)),
  ])
  if (input.hideLibrary) {
    const local = tracks.browse({
      kind: "track",
      query: "",
      limit: Number.MAX_SAFE_INTEGER,
    })
    for (const track of local)
      for (const key of recordingExclusionKeys(track)) excluded.add(key)
  }

  return Array.from(excluded)
}

async function record(
  result: SearchResponse,
  request: SearchRequest,
  history: History,
) {
  const id = randomUUID()
  try {
    await history.recordSearch({
      id,
      request,
      results: result.results,
      feedbackVectors: result.feedbackVectors,
    })
    result.searchId = id
  } catch (error) {
    result.warnings.push(
      `Could not save search history · ${error instanceof Error ? error.message : error}`,
    )
  }
  result.request = request
  return result
}

export function createSearchRunner(
  settings: DiscoverySettings,
  tracks: LocalTracks,
  history: History,
  canAnalyze: boolean,
  hasExternalDiscovery: boolean,
  providerError: string | undefined,
  engine: (model?: AcousticModel) => Search,
): Search {
  return async ({ signal, onProgress, ...input }) => {
    const request = snapshot(input, settings)
    request.hideLibrary = Boolean(request.hideLibrary && hasExternalDiscovery)
    const model = effectiveModel(request, canAnalyze, Boolean(input.model))
    const text = request.referenceId
      ? undefined
      : composeDescription(request.text ?? "", request.preferences ?? {})
    const excludeIdentities = await exclusions(request, tracks, history)
    const feedback = await history.feedback(request.model)
    const result = await engine(model)({
      ...request,
      text,
      model,
      feedback,
      signal,
      onProgress,
      excludeIdentities,
    })
    signal?.throwIfAborted()
    if (providerError) result.warnings.push(providerError)
    return record(result, request, history)
  }
}
