import { randomUUID } from "node:crypto"
import { mkdtemp, mkdir, readFile, rm, stat } from "node:fs/promises"
import { dirname, resolve, join } from "node:path"
import { generateDemo } from "../../examples/demo/generate.mjs"
import { loadProviderConfig } from "../../src/providers/configuration.mjs"
import { importLibrary } from "../../src/library/import.mjs"
import * as coreApi from "../../src/index.mjs"
import {
  clearCatalogPathSetting, configDirectory, defaultCatalogPath, isMissingFile, readCatalogPathSetting, resolveEnteredPath,
  saveCatalogPathSetting, updateCatalogFile, readSetting, saveSetting,
} from "./catalog-files"
import { optionalCatalogFields, requiredCatalogFields } from "./constants/catalog"
import { createDiscovery } from "./discovery"
import { loadDiscoverySettings, saveDiscoverySettings } from "./discovery-settings"
import { countLabel, errorMessage } from "./format"
import { saveProviderPatch } from "./provider-settings"
import type { CatalogEntry, CatalogSource, LoadedCatalog, MusicCore, MusicCoreApi, NewTrack } from "./types/core"
import type { DiscoveryConfiguration } from "./types/discovery"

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

const { createLocalTracks } = coreApi as unknown as MusicCoreApi

export async function loadMusicCore(catalogOption?: string): Promise<MusicCore> {
  const discovery = await loadDiscoverySettings()
  if (catalogOption !== undefined) return loadCatalog(resolve(catalogOption), "argument", discovery)

  const environmentPath = process.env.OBORO_LOOM_CATALOG
  if (environmentPath !== undefined) return loadCatalog(resolve(environmentPath), "environment", discovery)

  let settingsError: string | undefined
  const configuredPath = await readCatalogPathSetting().catch((error) => {
    settingsError = `Cannot read catalog settings · ${errorMessage(error)}`
  })

  return configuredPath
    ? loadCatalog(resolve(configuredPath), "settings", discovery)
    : loadCatalog(defaultCatalogPath(), "default", discovery, settingsError)
}

export async function connectCatalog(path: string, discovery: DiscoveryConfiguration): Promise<MusicCore> {
  const catalog = await loadCatalog(resolveEnteredPath(path), "settings", discovery)
  if (catalog.error) throw new Error(catalog.error)

  await saveCatalogPathSetting(catalog.path)

  return catalog
}

export async function useDefaultCatalog(discovery: DiscoveryConfiguration): Promise<MusicCore> {
  await clearCatalogPathSetting()

  return loadCatalog(defaultCatalogPath(), "default", discovery)
}

export async function connectDemo(discovery: DiscoveryConfiguration) {
  const previous = await readSetting("demo-library")
  if (previous && (await stat(previous).catch(() => undefined))?.isFile()) return connectCatalog(previous, discovery)
  const root = join(configDirectory(), "demo")
  await mkdir(root, { recursive: true })
  const directory = await mkdtemp(join(root, "library-"))
  try {
    const generated = await generateDemo(directory)
    await saveSetting("demo-library", generated)
    return await connectCatalog(generated, discovery)
  } catch (error) {
    await rm(directory, { recursive: true, force: true })
    throw error
  }
}

async function readEntries(path: string): Promise<CatalogEntry[]> {
  const entries: unknown = JSON.parse(await readFile(path, "utf8"))
  if (!Array.isArray(entries) || !entries.every(isCatalogEntry)) {
    throw new Error("Supply a JSON array of tracks with string id, title and artist fields.")
  }

  return entries
}

async function appendTrack(path: string, source: CatalogSource, track: NewTrack) {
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

async function readCatalog(path: string, source: CatalogSource): Promise<LoadedCatalog> {
  try {
    const entries = await readEntries(path)

    const tracks = createLocalTracks(entries, { root: dirname(path) })
    const library = entries.map(({ file, ...entry }) => ({ ...entry, hasAudio: Boolean(file), canPreview: Boolean(file) }))

    return { tracks, library, hasAudio: entries.some(({ file }) => Boolean(file)), catalog: "ready" }
  } catch (cause) {
    const empty = { tracks: createLocalTracks([]), library: [], hasAudio: false }

    if (isMissingFile(cause)) {
      return source === "default" ? { ...empty, catalog: "missing" }
        : { ...empty, catalog: "error", error: "Catalog JSON file was not found." }
    }

    const error = cause instanceof SyntaxError ? "The catalog has invalid JSON." : errorMessage(cause)

    return { ...empty, catalog: "error", error }
  }
}

async function loadCatalog(path: string, source: CatalogSource, discovery: DiscoveryConfiguration, settingsError?: string) {
  return buildMusicCore(await readCatalog(path, source), path, source, discovery, settingsError)
}

async function buildMusicCore(loaded: LoadedCatalog, path: string, source: CatalogSource,
  discovery: DiscoveryConfiguration, settingsError?: string): Promise<MusicCore> {
  const { tracks, library, catalog, error, hasAudio } = loaded
  const services = await createDiscovery(tracks, hasAudio, discovery.settings, path)

  async function inspectCatalog(signal: AbortSignal) {
    signal.throwIfAborted()
    const current = await readCatalog(path, source)
    signal.throwIfAborted()

    return { catalog: current.catalog, count: current.library.length, error: current.error }
  }

  return {
    catalog, path, source, error, settingsError, library, discovery, hasAudio, ...services,
    inspectCatalog,
    async checkProvider(id, signal, options) {
      if (id !== "local") return services.checkProvider(id, signal, options)

      const current = await inspectCatalog(signal)
      if (current.catalog !== "ready") throw new Error(current.error ?? "No catalog yet")

      return current.count ? countLabel(current.count, "track") : "Empty catalog"
    },
    async import(sourcePath, signal) {
      const result = await importLibrary(resolveEnteredPath(sourcePath), path, { signal })
      const next = await loadCatalog(path, source, discovery, settingsError)
      next.importSummary = { added: result.added, updated: result.updated, removed: result.removed, warnings: result.warnings }
      return next
    },
    reload: () => loadCatalog(path, source, discovery, settingsError),
    async addTrack(track) {
      await appendTrack(path, source, track)

      return loadCatalog(path, source, discovery, settingsError)
    },
    async configure(patch) {
      if (patch.providerFile) await loadProviderConfig(patch.providerFile)
      const next = await saveDiscoverySettings({ ...discovery.settings, ...patch })

      return buildMusicCore(loaded, path, source, next, settingsError)
    },
    async configureProvider(id, patch) {
      await saveProviderPatch(discovery.settings, id, patch)

      return buildMusicCore(loaded, path, source, discovery, settingsError)
    },
  }
}
