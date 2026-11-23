import { lstat, realpath } from "node:fs/promises"
import { join, resolve } from "node:path"
import {
  readProviderConfig,
  resolveProviderConfig,
} from "../../src/providers/configuration.mjs"
import { subsonicServerUrl } from "../../src/providers/navidrome-client.mjs"
import { writeJson } from "../../src/storage/json.mjs"
import { withWriter } from "../../src/storage/lock.mjs"
import {
  configDirectory,
  isMissingFile,
  resolveEnteredPath,
} from "./catalog-files"
import { providerForms, providerSettingsFile } from "./constants/providers"
import type { DiscoverySettings } from "./types/discovery"
import type {
  ProviderConfig,
  ProviderConfigId,
  ProviderEditField,
  ProviderEditValues,
  ProviderEditorId,
  ProviderFormField,
  ProviderFormValues,
  ProviderPatch,
} from "./types/integrations"

function providerFile(settings: DiscoverySettings) {
  const explicit = settings.providerFile || process.env.OBORO_PROVIDERS_FILE
  return explicit
    ? { path: resolve(explicit), optional: false }
    : { path: join(configDirectory(), providerSettingsFile), optional: true }
}

function configKey(id: ProviderConfigId) {
  return id === "open-audio" ? "openAudio" : id
}

async function readConfig(
  path: string,
  optional: boolean,
): Promise<ProviderConfig> {
  try {
    return await readProviderConfig(path)
  } catch (error) {
    if (optional && isMissingFile(error)) return {}
    throw error
  }
}

function section(
  config: ProviderConfig,
  id: ProviderConfigId,
): Record<string, unknown> {
  const value = config[configKey(id)]
  if (value === undefined) return {}
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Provider settings must be a JSON object.")
  }

  return { ...value }
}

export async function loadTuiProviderConfig(settings: DiscoverySettings) {
  const { path, optional } = providerFile(settings)
  const raw = await readConfig(path, optional)

  return { raw, config: resolveProviderConfig(raw, path) as ProviderConfig }
}

export function providerFormValues(
  config: ProviderConfig,
  id: ProviderEditorId,
): ProviderFormValues {
  const current = config[configKey(id)]
  const settings =
    current && typeof current === "object"
      ? (current as Record<string, unknown>)
      : {}
  const result: ProviderFormValues = {
    values: {},
    savedSecrets: [],
    saved: current !== undefined,
  }

  for (const field of providerForms[id] as readonly ProviderFormField[]) {
    const value = settings[field.key]
    if (typeof value !== "string" && typeof value !== "number") continue

    if (!field.secret) result.values[field.key] = String(value)
    else if (typeof value === "string" && value)
      result.savedSecrets.push(field.key)
  }

  return result
}

function updateSection(
  id: ProviderConfigId,
  current: Record<string, unknown>,
  patch: ProviderPatch,
) {
  const next = { ...current, ...patch }
  if (id === "deezer" || patch.enabled === false) return next

  for (const field of providerForms[id] as readonly ProviderFormField[]) {
    if (
      !field.optional &&
      (typeof next[field.key] !== "string" || !next[field.key])
    ) {
      throw new Error(`Required field · ${field.label}`)
    }
  }

  if (id === "spotify" && !/^[A-Z]{2}$/.test(String(next.market))) {
    throw new Error("Enter a two-letter market code, e.g. US.")
  }
  if (id === "navidrome") subsonicServerUrl(String(next.url))
  return next
}

export async function saveProviderPatch(
  settings: DiscoverySettings,
  id: ProviderConfigId,
  patch: ProviderPatch,
) {
  const { path, optional } = providerFile(settings)
  const existing = await lstat(path).catch((error) => {
    if (!optional || !isMissingFile(error)) throw error
  })

  const target = existing?.isSymbolicLink() ? await realpath(path) : path

  await withWriter(
    target,
    async () => {
      const config = await readConfig(target, optional && target === path)
      const next = updateSection(id, section(config, id), patch)

      await writeJson(target, { ...config, [configKey(id)]: next })
    },
    "Provider settings are being edited. Try again after the current update finishes.",
  )
}

export function providerFieldValue(
  key: ProviderEditField,
  input: string,
  secret?: boolean,
) {
  if (secret) return input || undefined
  const value = input.trim()
  if (key === "market") return value.toUpperCase() || undefined
  if (key === "manifest" && value.startsWith("~/"))
    return resolveEnteredPath(value)
  return value || undefined
}

export function providerFormPatch(
  id: ProviderEditorId,
  values: ProviderEditValues,
  initial?: ProviderEditValues,
): ProviderPatch {
  const patch: ProviderPatch = {}
  const fields: readonly ProviderFormField[] = providerForms[id]

  for (const { key, secret } of fields) {
    const input = values[key] ?? ""
    if (secret ? !input : input === (initial?.[key] ?? "")) continue

    patch[key] = providerFieldValue(key, input, secret)
  }

  return patch
}
