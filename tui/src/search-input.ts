import * as descriptions from "../../src/search/description.mjs"
import { validateFragment } from "../../src/audio.mjs"
import { modelChoices, searchDepths } from "./constants/discovery"
import { diversities, tempos, vocalModes } from "./constants/search"
import type { Preferences, SearchFields, SearchRequest } from "./types/search"

export function choice<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  label: string,
): T | undefined {
  if (!value) return undefined
  const selected = allowed.find((option) => option === value)
  if (!selected)
    throw new Error(`${label} must be one of ${allowed.join(", ")}.`)
  return selected
}

export function seconds(input: string) {
  if (/^\d+(\.\d+)?$/.test(input)) return Number(input)
  const match = /^(\d+):([0-5]\d(?:\.\d+)?)$/.exec(input)
  if (match) return Number(match[1]) * 60 + Number(match[2])
  throw new Error("Enter seconds or MM:SS.")
}

export const composeDescription = descriptions.composeDescription as (
  text: string,
  preferences: Preferences,
) => string

export function buildRequest(
  text: string,
  fields: SearchFields,
  duration?: number,
): SearchRequest {
  const { start, end, track, genre, mood, instrument } = fields
  const request: SearchRequest = {
    model: choice(
      fields.model,
      modelChoices.map((item) => item.id),
      "Model",
    ),
    depth: choice(fields.depth, searchDepths, "Depth"),
    diversity: choice(fields.diversity, diversities, "Diversity"),
    preferences: {
      genre,
      mood,
      instrument,
      tempo: choice(fields.tempo, tempos, "Tempo"),
      vocals: choice(fields.vocals, vocalModes, "Vocals"),
    },
  }
  if ((start || end) && !(track && start && end))
    throw new Error("A fragment needs a track, start and end.")
  if (track) {
    if (text.trim()) throw new Error("Choose a track or enter a description.")
    request.referenceId = track
    if (start && end)
      request.fragment = validateFragment(
        { startSeconds: seconds(start), endSeconds: seconds(end) },
        duration,
      )
  } else {
    if (!composeDescription(text, request.preferences ?? {}))
      throw new Error("Supply a search query or --track <id>. See --help.")
    request.text = text.trim()
  }

  return request
}

export function describeRequest(request: SearchRequest) {
  if (!request.referenceId)
    return composeDescription(request.text ?? "", request.preferences ?? {})
  const fragment = request.fragment
  return fragment
    ? `${request.referenceId} · ${fragment.startSeconds}–${fragment.endSeconds}s`
    : request.referenceId
}
