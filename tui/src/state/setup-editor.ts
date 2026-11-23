import type { ScrollBoxRenderable } from "@opentui/core"
import { batch, createEffect, createMemo, createSignal, type Accessor } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { buildRequest } from "../search-input"
import type { SearchRequest } from "../types/search"
import { resolveEnteredPath } from "../catalog-files"
import { providerFormActions, providerForms, providerSetupHints } from "../constants/providers"
import { setupForms } from "../constants/setup"
import { connectCatalog } from "../core"
import { audioDevice, executablePath } from "../discovery-settings"
import { errorMessage } from "../format"
import { providerFormPatch } from "../provider-settings"
import type { MusicCore } from "../types/core"
import type { ProviderEditorId, ProviderFormField } from "../types/integrations"
import type { SetupFormDefinition, SetupFormField, SetupFormFocus, SetupFormMode, SetupFormValues, StandardSetupForm } from "../types/tui"

export function createSetupEditor(core: Accessor<MusicCore>, onSaved: (next: MusicCore, mode: SetupFormMode, provider?: ProviderEditorId) => void,
  onRequest: (input: SearchRequest) => void) {
  const [mode, setMode] = createSignal<SetupFormMode>()
  const [focus, setFocus] = createSignal<SetupFormFocus>()
  const field = () => {
    const current = focus()
    return current === "save" || current === "cancel" ? undefined : current
  }
  const focusedAction = () => {
    const current = focus()
    return current === "save" || current === "cancel" ? current : undefined
  }
  const focusField = (key: SetupFormField) => setFocus(key)
  const [values, setValues] = createStore<SetupFormValues>({})
  const [error, setError] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  const [scrollbox, setScrollbox] = createSignal<ScrollBoxRenderable>()
  const [provider, setProvider] = createSignal<ProviderEditorId>()
  const [providerTitle, setProviderTitle] = createSignal("")
  const initialProvider = createMemo(() => {
    const id = provider()
    return id ? core().providerForm(id) : undefined
  })

  const connectsProvider = () => {
    const id = provider()
    return id && (!initialProvider()?.saved || !core().providerStatus.find(source => source.id === id)?.configured)
  }

  const form = createMemo<SetupFormDefinition | undefined>(() => {
    const current = mode()
    if (current === "provider") {
      const id = provider()
      return id ? {
        title: providerTitle(), action: connectsProvider() ? "Save and enable" : "Save settings", fields: providerForms[id],
      } : undefined
    }
    return current ? setupForms[current] : undefined
  })

  createEffect(() => {
    const current = field()
    if (current && form()) scrollbox()?.scrollChildIntoView(current)
  })

  const [hint, setHint] = createSignal("")
  function providerHint() {
    const id = provider()
    if (id) return providerSetupHints[id]
    const current = mode()
    if (current === "connect" || current === "import") return providerSetupHints[current]
  }

  function open(next: StandardSetupForm, initial: SetupFormValues = {}, message = "") {
    const { python, modelCache, device, ffmpeg, ffprobe } = core().discovery.settings

    batch(() => {
      setValues(reconcile(next === "audio" ? { python, modelCache, device, ffmpeg, ffprobe } : initial))
      setError(undefined)
      setHint(message)
      setMode(next)
      focusField(setupForms[next].fields[0].key)
    })
  }

  function openProvider(id: ProviderEditorId, title: string) {
    batch(() => {
      setValues(reconcile(core().providerForm(id).values))
      setError(undefined)
      setHint("")
      setProvider(id)
      setProviderTitle(title)
      setMode("provider")
      focusField(providerForms[id][0].key)
    })
  }

  function reset() {
    setMode(undefined)
    setProvider(undefined)
    setValues(reconcile({}))
  }

  function close() {
    if (!busy()) batch(reset)
  }

  function cycleField(offset: number, includeActions = false) {
    const fields = form()?.fields
    if (!fields || busy()) return

    const targets: SetupFormFocus[] = fields.map(({ key }) => key)
    if (includeActions) targets.push(...providerFormActions)
    const index = targets.findIndex(key => key === focus())
    setFocus(targets[(index + offset + targets.length) % targets.length])
  }

  function setValue(key: SetupFormField, value: string) {
    setValues(key, value)
    setError(undefined)
  }

  const value = (key: SetupFormField) => values[key]?.trim() || undefined

  function required(key: SetupFormField, message: string) {
    const input = value(key)
    if (input) return input

    focusField(key)
    throw new Error(message)
  }

  async function addTrack() {
    return core().addTrack({
      title: required("title", "Enter a track title."),
      artist: required("artist", "Enter an artist."),
      album: value("album"), genre: value("genre"), file: value("file"),
    })
  }

  function checkRequiredFields(fields: readonly ProviderFormField[]) {
    const savedSecrets = initialProvider()?.savedSecrets
    const missing = fields.find(({ key, optional, secret }) => !optional && (
      secret ? !values[key] && !savedSecrets?.includes(key) : !values[key]?.trim()
    ))

    if (!missing) return

    focusField(missing.key)
    throw new Error(`Required field · ${missing.label}`)
  }

  function saveProvider() {
    const id = provider()
    if (!id) return

    const fields: readonly ProviderFormField[] = providerForms[id]
    checkRequiredFields(fields)

    const patch = providerFormPatch(id, values, initialProvider()?.values)
    if (connectsProvider()) patch.enabled = true

    return Object.keys(patch).length ? core().configureProvider(id, patch) : core()
  }

  function save(current: SetupFormMode) {
    switch (current) {
      case "connect":
        return connectCatalog(required("path", "Enter a catalog JSON path."), core().discovery)
      case "import":
        return core().import(required("path", "Enter the music folder or JSON path."))
      case "provider":
        return saveProvider()
      case "options": {
        const fields = Object.fromEntries(Object.entries(values).map(([key, item]) => [key, item?.trim() || undefined]))
        const track = core().library.find(item => item.id === fields.track)
        const request = buildRequest(fields.description ?? "", fields, track?.duration)
        return () => onRequest(request)
      }
      case "add":
        return addTrack()
      case "audio": {
        const cache = value("modelCache")

        return core().configure({
          python: executablePath(value("python")),
          modelCache: cache ? resolveEnteredPath(cache) : undefined,
          device: audioDevice(value("device")?.toLowerCase()),
          ffmpeg: executablePath(value("ffmpeg")),
          ffprobe: executablePath(value("ffprobe")),
        })
      }
    }
  }

  async function submit() {
    const current = mode()
    if (!current || busy()) return

    const savedProvider = provider()

    setError(undefined)
    setBusy(true)

    try {
      const next = await save(current)

      batch(() => {
        reset()
        if (typeof next === "function") next()
        else if (next) onSaved(next, current, savedProvider)
      })
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return {
    hint, form, values, field, error, busy, open, openProvider, close, focusField, cycleField, setValue, setScrollbox, submit,
    focusedAction,
    submitFocused: () => focusedAction() === "cancel" ? close() : void submit(),
    hasSavedSecret: (key: SetupFormField) => initialProvider()?.savedSecrets.some(field => field === key),
    providerHint,
    isOpen: () => mode() !== undefined,
    actionLabel: () => busy() ? "Saving…" : form()?.action,
  }
}
