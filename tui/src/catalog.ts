import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { dirname } from "node:path"
import * as coreApi from "../../src/index.mjs"
import { isMissingFile, updateCatalogFile } from "./catalog-files"
import {
  optionalCatalogFields,
  requiredCatalogFields,
} from "./constants/catalog"
import { errorMessage } from "./format"
import type {
  CatalogEntry,
  CatalogSource,
  LoadedCatalog,
  MusicCoreApi,
  NewTrack,
} from "./types/core"

function isCatalogEntry(value: unknown): value is CatalogEntry {
  if (!value || typeof value !== "object") return false

  const entry = value as Record<string, unknown>
  const { duration } = entry
  if (
    duration !== undefined &&
    (typeof duration !== "number" || !Number.isFinite(duration) || duration < 0)
  ) {
    return false
  }

  return (
    requiredCatalogFields.every((key) => typeof entry[key] === "string") &&
    optionalCatalogFields.every(
      (key) => entry[key] === undefined || typeof entry[key] === "string",
    )
  )
}

const { createLocalTracks } = coreApi as unknown as MusicCoreApi

async function readEntries(path: string): Promise<CatalogEntry[]> {
  const entries: unknown = JSON.parse(await readFile(path, "utf8"))
  if (!Array.isArray(entries) || !entries.every(isCatalogEntry)) {
    throw new Error(
      "Supply a JSON array of tracks with string id, title and artist fields.",
    )
  }

  return entries
}

export async function appendTrack(
  path: string,
  source: CatalogSource,
  track: NewTrack,
) {
  await updateCatalogFile(path, async () => {
    const entries: CatalogEntry[] = await readEntries(path).catch((error) => {
      if (isMissingFile(error) && source === "default") return []

      throw error
    })
    entries.push({ id: randomUUID(), ...track })
    createLocalTracks(entries, { root: dirname(path) })

    return `${JSON.stringify(entries, null, 2)}\n`
  })
}

export async function readCatalog(
  path: string,
  source: CatalogSource,
): Promise<LoadedCatalog> {
  try {
    const entries = await readEntries(path)

    const tracks = createLocalTracks(entries, { root: dirname(path) })
    const library = entries.map(({ file, ...entry }) => ({
      ...entry,
      hasAudio: Boolean(file),
      canPreview: Boolean(file),
    }))

    return {
      tracks,
      library,
      hasAudio: entries.some(({ file }) => Boolean(file)),
      catalog: "ready",
    }
  } catch (cause) {
    const empty = {
      tracks: createLocalTracks([]),
      library: [],
      hasAudio: false,
    }

    if (isMissingFile(cause)) {
      return source === "default"
        ? { ...empty, catalog: "missing" }
        : {
            ...empty,
            catalog: "error",
            error: "Catalog JSON file was not found.",
          }
    }

    const error =
      cause instanceof SyntaxError
        ? "The catalog has invalid JSON."
        : errorMessage(cause)

    return { ...empty, catalog: "error", error }
  }
}
