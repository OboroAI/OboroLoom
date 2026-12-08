import { saveSetupForm } from "../setup-actions"
import type { ScrollBoxRenderable } from "@opentui/core"
import {
  batch,
  createEffect,
  createMemo,
  createSignal,
  type Accessor,
} from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import type { SearchRequest } from "../types/search"
import {
  providerFormActions,
  providerForms,
  providerSetupHints,
} from "../constants/providers"
import { setupForms } from "../constants/setup"
import { errorMessage } from "../format"
import type { MusicCore } from "../types/core"
import type { ProviderEditorId } from "../types/integrations"
import type {
  SetupFormDefinition,
  SetupFormField,
  SetupFormFocus,
  SetupFormMode,
  SetupFormValues,
  StandardSetupForm,
} from "../types/setup"

export function createSetupEditor(
  core: Accessor<MusicCore>,
  onSaved: (
    next: MusicCore,
    mode: SetupFormMode,
    provider?: ProviderEditorId,
  ) => void,
  onRequest: (input: SearchRequest) => void,
) {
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
    return (
      id &&
      (!initialProvider()?.saved ||
        !core().providerStatus.find((source) => source.id === id)?.configured)
    )
  }

  const form = createMemo<SetupFormDefinition | undefined>(() => {
    const current = mode()
    if (current === "provider") {
      const id = provider()
      return id
        ? {
            title: providerTitle(),
            action: connectsProvider() ? "Save and enable" : "Save settings",
            fields: providerForms[id],
          }
        : undefined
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
    if (current === "audio") return providerSetupHints.audio
    if (current === "connect" || current === "import")
      return providerSetupHints[current]
  }

  function open(
    next: StandardSetupForm,
    initial: SetupFormValues = {},
    message = "",
  ) {
    const { python, modelCache, device, ffmpeg, ffprobe } =
      core().discovery.settings

    batch(() => {
      setValues(
        reconcile(
          next === "audio"
            ? { python, modelCache, device, ffmpeg, ffprobe }
            : initial,
        ),
      )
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
    const index = targets.findIndex((key) => key === focus())
    setFocus(targets[(index + offset + targets.length) % targets.length])
  }

  function setValue(key: SetupFormField, value: string) {
    setValues(key, value)
    setError(undefined)
  }

  function cycleOptions(key: SetupFormField, offset: number) {
    const options = form()?.fields.find((item) => item.key === key)?.options
    if (!options || busy()) return false

    const index = options.findIndex(
      (option) => option.value === (values[key] ?? ""),
    )
    const next = options[(index + offset + options.length) % options.length]
    setValues(key, next.value)
    setError(undefined)
    return true
  }

  const selectFocused = () => {
    const current = field()
    return Boolean(
      current && form()?.fields.find((item) => item.key === current)?.options,
    )
  }

  function cycleFocusedOptions(offset: number) {
    const current = field()
    return current ? cycleOptions(current, offset) : false
  }

  async function submit() {
    const current = mode()
    if (!current || busy()) return

    const savedProvider = provider()

    setError(undefined)
    setBusy(true)

    try {
      const next = await saveSetupForm(current, {
        core: core(),
        values,
        provider: savedProvider,
        initialProvider: initialProvider(),
        connectProvider: Boolean(connectsProvider()),
        focusField,
        onRequest,
      })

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
    mode,
    hint,
    form,
    values,
    field,
    error,
    busy,
    open,
    openProvider,
    close,
    focusField,
    cycleField,
    cycleOptions,
    cycleFocusedOptions,
    selectFocused,
    setValue,
    setScrollbox,
    submit,
    focusedAction,
    submitFocused: () =>
      focusedAction() === "cancel" ? close() : void submit(),
    hasSavedSecret: (key: SetupFormField) =>
      initialProvider()?.savedSecrets.some((field) => field === key),
    providerHint,
    isOpen: () => mode() !== undefined,
    actionLabel: () => (busy() ? "Saving…" : form()?.action),
  }
}
