import type { ScrollBoxRenderable } from "@opentui/core"
import { batch, createEffect, createMemo, createSignal, type Accessor } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { resolveEnteredPath } from "../catalog-files"
import { setupForms } from "../constants/setup"
import { connectCatalog } from "../core"
import { audioDevice, executablePath } from "../discovery-settings"
import { errorMessage } from "../format"
import type { MusicCore } from "../types/core"
import type { SetupFormField, SetupFormMode, SetupFormValues } from "../types/tui"

export function createSetupEditor(core: Accessor<MusicCore>, onSaved: (next: MusicCore, mode: SetupFormMode) => void) {
  const [mode, setMode] = createSignal<SetupFormMode>()
  const [field, focusField] = createSignal<SetupFormField>()
  const [values, setValues] = createStore<SetupFormValues>({})
  const [error, setError] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  const [scrollbox, setScrollbox] = createSignal<ScrollBoxRenderable>()

  const form = createMemo(() => {
    const current = mode()
    return current ? setupForms[current] : undefined
  })

  createEffect(() => {
    const current = field()
    if (current && form()) scrollbox()?.scrollChildIntoView(current)
  })

  function open(next: SetupFormMode) {
    const { python, modelCache, device, ffmpeg, ffprobe } = core().discovery.settings

    batch(() => {
      setValues(reconcile(next === "audio" ? { python, modelCache, device, ffmpeg, ffprobe } : {}))
      setError(undefined)
      setMode(next)
      focusField(setupForms[next].fields[0].key)
    })
  }

  function close() {
    if (!busy()) setMode(undefined)
  }

  function cycleField(offset: number) {
    const fields = form()?.fields
    if (!fields || busy()) return

    const index = fields.findIndex(({ key }) => key === field())
    focusField(fields[(index + offset + fields.length) % fields.length].key)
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

  function save(current: SetupFormMode) {
    switch (current) {
      case "connect":
        return connectCatalog(required("path", "Enter a catalog JSON path."), core().discovery)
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

    setError(undefined)
    setBusy(true)

    try {
      const next = await save(current)

      batch(() => {
        setMode(undefined)
        onSaved(next, current)
      })
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return {
    form, values, field, error, busy, open, close, focusField, cycleField, setValue, setScrollbox, submit,
    isOpen: () => mode() !== undefined,
    actionLabel: () => busy() ? "Saving…" : form()?.action,
  }
}
