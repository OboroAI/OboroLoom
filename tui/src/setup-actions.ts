import { resolveEnteredPath } from "./catalog-files"
import { providerForms } from "./constants/providers"
import { connectCatalog } from "./core"
import { audioDevice, executablePath } from "./discovery-settings"
import { providerFormPatch } from "./provider-settings"
import { buildRequest } from "./search-input"
import type { ProviderFormField } from "./types/integrations"
import type {
  SetupFormField,
  SetupFormMode,
  SetupSaveOptions,
} from "./types/setup"

export function saveSetupForm(
  mode: SetupFormMode,
  {
    core,
    values,
    provider,
    initialProvider,
    connectProvider,
    focusField,
    onRequest,
  }: SetupSaveOptions,
) {
  const value = (key: SetupFormField) => values[key]?.trim() || undefined

  function required(key: SetupFormField, message: string) {
    const input = value(key)
    if (input) return input

    focusField(key)
    throw new Error(message)
  }

  async function addTrack() {
    return core.addTrack({
      title: required("title", "Enter a track title."),
      artist: required("artist", "Enter an artist."),
      album: value("album"),
      genre: value("genre"),
      file: value("file"),
    })
  }

  function checkRequiredFields(fields: readonly ProviderFormField[]) {
    const savedSecrets = initialProvider?.savedSecrets
    const missing = fields.find(
      ({ key, optional, secret }) =>
        !optional &&
        (secret
          ? !values[key] && !savedSecrets?.includes(key)
          : !values[key]?.trim()),
    )

    if (!missing) return

    focusField(missing.key)
    throw new Error(`Required field · ${missing.label}`)
  }

  function saveProvider() {
    const id = provider
    if (!id) return

    const fields: readonly ProviderFormField[] = providerForms[id]
    checkRequiredFields(fields)

    const patch = providerFormPatch(id, values, initialProvider?.values)
    if (connectProvider) patch.enabled = true

    return Object.keys(patch).length ? core.configureProvider(id, patch) : core
  }

  switch (mode) {
    case "connect":
      return connectCatalog(
        required("path", "Enter a catalog JSON path."),
        core.discovery,
      )
    case "import":
      return core.import(
        required("path", "Enter the music folder or JSON path."),
      )
    case "provider":
      return saveProvider()
    case "options": {
      const fields = Object.fromEntries(
        Object.entries(values).map(([key, item]) => [
          key,
          item?.trim() || undefined,
        ]),
      )
      const track = core.library.find((item) => item.id === fields.track)
      const request = buildRequest(
        fields.description ?? "",
        fields,
        track?.duration,
      )
      return () => onRequest(request)
    }
    case "add":
      return addTrack()
    case "audio": {
      const cache = value("modelCache")

      return core.configure({
        python: executablePath(value("python")),
        modelCache: cache ? resolveEnteredPath(cache) : undefined,
        device: audioDevice(value("device")?.toLowerCase()),
        ffmpeg: executablePath(value("ffmpeg")),
        ffprobe: executablePath(value("ffprobe")),
      })
    }
  }
}
