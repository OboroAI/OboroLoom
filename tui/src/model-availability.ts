import { createHash } from "node:crypto"
import { join } from "node:path"
import { readJson, writeJson } from "../../src/storage/json.mjs"
import { configuredAudioRuntime } from "./audio-runtime"
import { configDirectory } from "./catalog-files"
import {
  modelAvailabilityDirectory,
  modelStartupChecks,
} from "./constants/models"
import type { AcousticModel, DiscoverySettings } from "./types/discovery"
import type {
  ModelAvailability,
  ModelAvailabilityRecord,
  ModelAvailabilityRecords,
} from "./types/models"

export async function loadModelAvailability(
  settings: DiscoverySettings,
  previous?: ModelAvailability,
): Promise<ModelAvailability> {
  const runtime = createHash("sha256")
    .update(JSON.stringify(configuredAudioRuntime(settings)))
    .digest("hex")
  const key = join(configDirectory(), modelAvailabilityDirectory, runtime)
  if (previous?.key === key) return previous

  const records: ModelAvailabilityRecords = {}
  const listeners = new Set<(model: AcousticModel) => void>()
  const file = (model: AcousticModel) => join(key, `${model}.json`)
  let writing = Promise.resolve()

  await Promise.all(
    modelStartupChecks.map(async (model) => {
      const saved = await readJson(file(model)).catch(() => undefined)
      if (saved)
        records[model] = {
          available: saved.available === true,
          downloaded: saved.downloaded === true,
        }
    }),
  )

  function update(
    model: AcousticModel,
    patch: Partial<ModelAvailabilityRecord>,
  ) {
    const previous = records[model]
    const next = { available: false, downloaded: false, ...previous, ...patch }
    if (
      previous?.available === next.available &&
      previous?.downloaded === next.downloaded
    )
      return writing

    records[model] = next
    for (const listener of listeners) listener(model)

    // Availability is a cache: a failed write must not break model execution.
    writing = writing.then(() => writeJson(file(model), next)).catch(() => {})
    return writing
  }

  return {
    key,
    get: (model) => records[model],
    update,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
