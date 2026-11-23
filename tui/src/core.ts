import { appendTrack, readCatalog } from "./catalog"
import { mkdtemp, mkdir, rm, stat } from "node:fs/promises"
import { resolve, join } from "node:path"
import { generateDemo } from "../../examples/demo/generate.mjs"
import { loadProviderConfig } from "../../src/providers/configuration.mjs"
import { importLibrary } from "../../src/library/import.mjs"
import {
  clearCatalogPathSetting,
  configDirectory,
  defaultCatalogPath,
  readCatalogPathSetting,
  resolveEnteredPath,
  saveCatalogPathSetting,
  readSetting,
  saveSetting,
} from "./catalog-files"
import { createDiscovery } from "./discovery"
import {
  loadDiscoverySettings,
  saveDiscoverySettings,
} from "./discovery-settings"
import { countLabel, errorMessage } from "./format"
import { saveProviderPatch } from "./provider-settings"
import type { CatalogSource, LoadedCatalog, MusicCore } from "./types/core"
import type { DiscoveryConfiguration } from "./types/discovery"
import type { ModelAvailability } from "./types/models"

export async function loadMusicCore(
  catalogOption?: string,
): Promise<MusicCore> {
  const discovery = await loadDiscoverySettings()
  if (catalogOption !== undefined)
    return loadCatalog(resolve(catalogOption), "argument", discovery)

  const environmentPath = process.env.OBORO_LOOM_CATALOG
  if (environmentPath !== undefined)
    return loadCatalog(resolve(environmentPath), "environment", discovery)

  let settingsError: string | undefined
  const configuredPath = await readCatalogPathSetting().catch((error) => {
    settingsError = `Cannot read catalog settings · ${errorMessage(error)}`
  })

  return configuredPath
    ? loadCatalog(resolve(configuredPath), "settings", discovery)
    : loadCatalog(defaultCatalogPath(), "default", discovery, settingsError)
}

export async function connectCatalog(
  path: string,
  discovery: DiscoveryConfiguration,
): Promise<MusicCore> {
  const catalog = await loadCatalog(
    resolveEnteredPath(path),
    "settings",
    discovery,
  )
  if (catalog.error) throw new Error(catalog.error)

  await saveCatalogPathSetting(catalog.path)

  return catalog
}

export async function useDefaultCatalog(
  discovery: DiscoveryConfiguration,
): Promise<MusicCore> {
  await clearCatalogPathSetting()

  return loadCatalog(defaultCatalogPath(), "default", discovery)
}

export async function connectDemo(discovery: DiscoveryConfiguration) {
  const previous = await readSetting("demo-library")
  if (previous && (await stat(previous).catch(() => undefined))?.isFile())
    return connectCatalog(previous, discovery)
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

async function loadCatalog(
  path: string,
  source: CatalogSource,
  discovery: DiscoveryConfiguration,
  settingsError?: string,
  availability?: ModelAvailability,
) {
  return buildMusicCore(
    await readCatalog(path, source),
    path,
    source,
    discovery,
    settingsError,
    availability,
  )
}

async function buildMusicCore(
  loaded: LoadedCatalog,
  path: string,
  source: CatalogSource,
  discovery: DiscoveryConfiguration,
  settingsError?: string,
  availability?: ModelAvailability,
): Promise<MusicCore> {
  const { tracks, library, catalog, error, hasAudio } = loaded
  const services = await createDiscovery(
    tracks,
    hasAudio,
    discovery.settings,
    path,
    availability,
  )

  async function inspectCatalog(signal: AbortSignal) {
    signal.throwIfAborted()
    const current = await readCatalog(path, source)
    signal.throwIfAborted()

    return {
      catalog: current.catalog,
      count: current.library.length,
      error: current.error,
    }
  }

  return {
    catalog,
    path,
    source,
    error,
    settingsError,
    library,
    discovery,
    hasAudio,
    ...services,
    inspectCatalog,
    async checkProvider(id, signal, options) {
      if (id !== "local") return services.checkProvider(id, signal, options)

      const current = await inspectCatalog(signal)
      if (current.catalog !== "ready")
        throw new Error(current.error ?? "No catalog yet")

      return current.count
        ? countLabel(current.count, "track")
        : "Empty catalog"
    },
    async import(sourcePath, signal) {
      const result = await importLibrary(resolveEnteredPath(sourcePath), path, {
        signal,
      })
      const next = await loadCatalog(
        path,
        source,
        discovery,
        settingsError,
        services.modelAvailability,
      )
      next.importSummary = {
        added: result.added,
        updated: result.updated,
        removed: result.removed,
        warnings: result.warnings,
      }
      return next
    },
    reload: () =>
      loadCatalog(
        path,
        source,
        discovery,
        settingsError,
        services.modelAvailability,
      ),
    async addTrack(track) {
      await appendTrack(path, source, track)

      return loadCatalog(
        path,
        source,
        discovery,
        settingsError,
        services.modelAvailability,
      )
    },
    async configure(patch) {
      if (patch.providerFile) await loadProviderConfig(patch.providerFile)
      const next = await saveDiscoverySettings({
        ...discovery.settings,
        ...patch,
      })

      return buildMusicCore(
        loaded,
        path,
        source,
        next,
        settingsError,
        services.modelAvailability,
      )
    },
    async configureProvider(id, patch) {
      await saveProviderPatch(discovery.settings, id, patch)

      return buildMusicCore(
        loaded,
        path,
        source,
        discovery,
        settingsError,
        services.modelAvailability,
      )
    },
  }
}
