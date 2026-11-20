import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import * as coreApi from "../../src/index.mjs"

export interface Track {
  id: string
  title: string
  artist: string
  album?: string
  genre?: string
  duration?: number
}

type CatalogEntry = Track & { file?: string }
type Search = (input: { text: string; signal?: AbortSignal }) => Promise<{
  results: Track[]
  warnings: string[]
}>

function isEntry(value: unknown): value is CatalogEntry {
  if (!value || typeof value !== "object") return false
  const entry = value as Record<string, unknown>
  return ["id", "title", "artist"].every((key) => typeof entry[key] === "string")
    && ["album", "genre", "file"].every((key) => entry[key] === undefined || typeof entry[key] === "string")
    && (entry.duration === undefined || (typeof entry.duration === "number" && Number.isFinite(entry.duration) && entry.duration >= 0))
}

// Music Core is JavaScript. Describe the catalog methods that this client uses.
interface LocalTracks {
  search(input: { query: string; limit: number; signal: AbortSignal }): { tracks: Track[] }
}

const { createLocalTracks, createSearch } = coreApi as unknown as {
  createLocalTracks(entries: CatalogEntry[], options?: { root: string }): LocalTracks
  createSearch(options: { tracks: LocalTracks }): Search
}

// Keep terminal output on a single line and remove embedded control sequences.
export function singleLine(value: string): string {
  return Bun.stripANSI(value).replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim()
}

export function errorMessage(error: unknown): string {
  return singleLine(error instanceof Error ? error.message : String(error))
}

export async function loadMusicCore(catalogOption?: string) {
  const configuredPath = catalogOption ?? process.env.OBORO_MUSIC_CATALOG
  const configDirectory = process.env.XDG_CONFIG_HOME || join(homedir(), ".config")
  const path = resolve(configuredPath ?? join(configDirectory, "oboro-music", "catalog.json"))
  let library: Track[] = []
  let catalog: "ready" | "missing" | "error" = "missing"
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
    if (configuredPath !== undefined || !missing) {
      catalog = "error"
      error = cause instanceof SyntaxError ? "The catalog contains invalid JSON." : errorMessage(cause)
    }
  }

  const search = createSearch({ tracks })
  return {
    catalog,
    path,
    error,
    library,
    search,
    async filter(query: string, signal: AbortSignal): Promise<Track[]> {
      return tracks.search({ query, limit: library.length, signal }).tracks
    },
  }
}

export type MusicCore = Awaited<ReturnType<typeof loadMusicCore>>
