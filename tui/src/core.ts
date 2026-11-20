import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import * as coreApi from "../../src/index.mjs"
import { optionalCatalogFields, requiredCatalogFields } from "./constants/catalog"
import { errorMessage } from "./format"
import type { CatalogEntry, CatalogSource, LoadedCatalog, MusicCore, MusicCoreApi, Track } from "./types/core"

function isCatalogEntry(value: unknown): value is CatalogEntry {
  if (!value || typeof value !== "object") return false

  const entry = value as Record<string, unknown>
  const { duration } = entry
  if (duration !== undefined && (typeof duration !== "number" || !Number.isFinite(duration) || duration < 0)) {
    return false
  }

  return requiredCatalogFields.every((key) => typeof entry[key] === "string")
    && optionalCatalogFields.every((key) => entry[key] === undefined || typeof entry[key] === "string")
}

const { createLocalTracks, createSearch } = coreApi as unknown as MusicCoreApi

export function loadMusicCore(catalogOption?: string): Promise<MusicCore> {
  if (catalogOption !== undefined) return loadCatalog(resolve(catalogOption), "argument")

  const environmentPath = process.env.OBORO_MUSIC_CATALOG
  if (environmentPath !== undefined) return loadCatalog(resolve(environmentPath), "environment")

  const configDirectory = process.env.XDG_CONFIG_HOME || join(homedir(), ".config")

  return loadCatalog(resolve(configDirectory, "oboro-music", "catalog.json"), "default")
}

async function readCatalog(path: string, source: CatalogSource): Promise<LoadedCatalog> {
  try {
    const entries: unknown = JSON.parse(await readFile(path, "utf8"))
    if (!Array.isArray(entries) || !entries.every(isCatalogEntry)) {
      throw new Error("Supply a JSON array of tracks with string id, title and artist fields.")
    }

    const tracks = createLocalTracks(entries, { root: dirname(path) })
    const library = entries.map(({ id, title, artist, album, genre, duration }) => ({
      id, title, artist, album, genre, duration,
    }))

    return { tracks, library, catalog: "ready" }
  } catch (cause) {
    const empty = { tracks: createLocalTracks([]), library: [] }

    const missing = typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT"
    if (source === "default" && missing) return { ...empty, catalog: "missing" }

    const error = cause instanceof SyntaxError ? "The catalog contains invalid JSON." : errorMessage(cause)

    return { ...empty, catalog: "error", error }
  }
}

async function loadCatalog(path: string, source: CatalogSource): Promise<MusicCore> {
  const { catalog, library, tracks, error } = await readCatalog(path, source)

  return {
    catalog,
    path,
    source,
    error,
    library,
    search: createSearch({ tracks }),
    async filter(query: string, signal: AbortSignal): Promise<Track[]> {
      return tracks.search({ query, limit: library.length, signal }).tracks
    },
    reload: () => loadCatalog(path, source),
  }
}
