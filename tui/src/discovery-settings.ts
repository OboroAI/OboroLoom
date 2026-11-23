import { readSetting, resolveEnteredPath, saveSetting } from "./catalog-files"
import {
  audioDevices,
  audioFields,
  defaultDiscoverySettings,
  discoverySettingsFile,
  modelChoices,
  searchDepths,
} from "./constants/discovery"
import { errorMessage } from "./format"
import type {
  AudioDevice,
  DiscoveryConfiguration,
  DiscoverySettings,
} from "./types/discovery"

export function audioDevice(value?: string): AudioDevice | undefined {
  if (!value) return undefined

  const device = audioDevices.find((option) => option === value)
  if (!device) throw new Error("Device must be cpu or mps.")

  return device
}

export function executablePath(value?: string) {
  return value?.includes("/") ? resolveEnteredPath(value) : value || undefined
}

function parseSettings(content: string): DiscoverySettings {
  const settings: unknown = JSON.parse(content)
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new Error("Expected a JSON object.")
  }

  const saved = settings as Partial<DiscoverySettings>
  const { listenBrainz, depth, model, device } = {
    ...defaultDiscoverySettings,
    ...saved,
  }
  if (
    typeof listenBrainz !== "boolean" ||
    !searchDepths.includes(depth) ||
    !modelChoices.some(({ id }) => id === model) ||
    audioFields.some(
      (key) => saved[key] !== undefined && typeof saved[key] !== "string",
    )
  ) {
    throw new Error("Invalid provider, model or audio settings.")
  }

  if (saved.language && !["en", "ru"].includes(saved.language))
    throw new Error("Unknown language.")
  if (
    saved.providerFile !== undefined &&
    typeof saved.providerFile !== "string"
  )
    throw new Error("Invalid providers file.")
  return {
    providerFile: saved.providerFile,
    language: saved.language,
    hideSeen: saved.hideSeen === true,
    hideKnown: saved.hideKnown === true,
    hideLibrary: saved.hideLibrary === true,
    listenBrainz,
    depth,
    model,
    device: audioDevice(device),
    python: saved.python,
    modelCache: saved.modelCache,
    ffmpeg: saved.ffmpeg,
    ffprobe: saved.ffprobe,
  }
}

export async function loadDiscoverySettings(): Promise<DiscoveryConfiguration> {
  try {
    const content = await readSetting(discoverySettingsFile)
    const settings = content ? parseSettings(content) : defaultDiscoverySettings

    return { settings }
  } catch (cause) {
    return {
      settings: defaultDiscoverySettings,
      error: `Cannot read Discovery settings · ${errorMessage(cause)}`,
    }
  }
}

export async function saveDiscoverySettings(settings: DiscoverySettings) {
  await saveSetting(
    discoverySettingsFile,
    `${JSON.stringify(settings, null, 2)}\n`,
  )

  return { settings }
}
