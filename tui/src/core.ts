import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import * as coreApi from "../../src/index.mjs"
import type { CatalogEntry, CatalogSource, CatalogState, MusicCore, MusicCoreApi, Track } from "./types/core"

function isEntry(value: unknown): value is CatalogEntry {
  if (!value || typeof value !== "object") return false
  const entry = value as Record<string, unknown>
  return ["id", "title", "artist"].every((key) => typeof entry[key] === "string")
    && ["album", "genre", "file"].every((key) => entry[key] === undefined || typeof entry[key] === "string")
    && (entry.duration === undefined || (typeof entry.duration === "number" && Number.isFinite(entry.duration) && entry.duration >= 0))
}

const { createLocalTracks, createSearch } = coreApi as unknown as MusicCoreApi

// Keep terminal output on a single line and remove embedded control sequences.
export function singleLine(value: string): string {
  return Bun.stripANSI(value).replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim()
}

export function errorMessage(error: unknown): string {
  return singleLine(error instanceof Error ? error.message : String(error))
}

export function loadMusicCore(catalogOption?: string): Promise<MusicCore> {
  const environmentPath = process.env.OBORO_MUSIC_CATALOG
  const source = catalogOption !== undefined ? "argument" : environmentPath !== undefined ? "environment" : "default"
  const configDirectory = process.env.XDG_CONFIG_HOME || join(homedir(), ".config")
  const path = resolve(catalogOption ?? environmentPath ?? join(configDirectory, "oboro-music", "catalog.json"))
  return loadCatalog(path, source)
}

async function loadCatalog(path: string, source: CatalogSource): Promise<MusicCore> {
  let library: Track[] = []
  let catalog: CatalogState = "missing"
  let error: string | undefined
  let tracks = createLocalTracks([])

  try {
    const entries: unknown = JSON.parse(await readFile(path, "utf8"))
    if (!Array.isArray(entries) || !entries.every(isEntry)) {
      throw new Error("Supply a JSON array of tracks with string id, title and artist fields.")
    }
    tracks = createLocalTracks(entries, { root: dirname(path) })
    library = entries.map(({ id, title, artist, album, genre, duration }) => ({ id, title, artist, album, genre, duration }))
    catalog = "ready"
  } catch (cause) {
    const missing = typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT"
    if (source !== "default" || !missing) {
      catalog = "error"
      error = cause instanceof SyntaxError ? "The catalog contains invalid JSON." : errorMessage(cause)
    }
  }

  const search = createSearch({ tracks })
  return {
    catalog,
    path,
    source,
    error,
    library,
    search,
    async filter(query: string, signal: AbortSignal): Promise<Track[]> {
      return tracks.search({ query, limit: library.length, signal }).tracks
    },
    reload: () => loadCatalog(path, source),
  }
}
