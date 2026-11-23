import type { ScrollBoxRenderable } from "@opentui/core"
import { createEffect, createSignal, onMount } from "solid-js"
import {
  providerCards,
  providerForms,
  providerStartupChecks,
} from "../constants/providers"
import { colors } from "../constants/tui"
import type {
  ProviderCardId,
  ProviderEditorId,
  SuiteProviderStatus,
} from "../types/integrations"
import type {
  ButtonProps,
  ProviderCardProps,
  ProvidersStateOptions,
} from "../types/tui"
import { createProviderHealth } from "./provider-health"

function editable(id: ProviderCardId): id is ProviderEditorId {
  return Object.hasOwn(providerForms, id)
}

export function createProvidersState({
  core,
  setup,
  openCatalog,
  openImport,
  openProvider,
  testLabel,
  connectLabel,
  scrollAlignment,
  t,
}: ProvidersStateOptions) {
  const [selected, select] = createSignal<ProviderCardId>("listenbrainz")
  const [errors, setErrors] = createSignal<
    Partial<Record<ProviderCardId, string>>
  >({})
  const [saving, setSaving] = createSignal<ProviderCardId>()
  const [scroll, setScroll] = createSignal<ScrollBoxRenderable>()
  const health = createProviderHealth(core)

  createEffect(() =>
    scroll()?.scrollChildIntoView(selected(), { align: scrollAlignment() }),
  )
  onMount(checkStartupProviders)

  function checkStartupProviders() {
    for (const id of providerStartupChecks) void health.check(id)
  }

  const status = (id: ProviderCardId) =>
    core().providerStatus.find((item) => item.id === id)
  const canEdit = () => setup.canConfigure()

  function changed(id: ProviderCardId) {
    setErrors((previous) => ({ ...previous, [id]: undefined }))
    health.invalidate(id)
    void health.check(id)
  }

  function reset() {
    health.reset()
    setErrors({})
    checkStartupProviders()
  }

  function move(offset: number) {
    const index = providerCards.findIndex((card) => card.id === selected())
    const next = Math.max(0, Math.min(providerCards.length - 1, index + offset))
    select(providerCards[next].id)
  }

  function configure(id: ProviderCardId) {
    if (!canEdit()) return

    if (id === "local") openCatalog()
    else if (editable(id)) openProvider(id, status(id)?.name ?? id)
  }

  function importFolder() {
    if (canEdit()) openImport()
  }

  async function toggle(id: ProviderCardId) {
    const source = status(id)
    if (!source || !canEdit() || (!source.enabled && !source.configured)) return

    health.cancel(id)
    setSaving(id)
    const enabled = !source.enabled
    const load = () =>
      source.id === "listenbrainz"
        ? core().configure({ listenBrainz: enabled })
        : core().configureProvider(source.id, { enabled })

    const saved = await setup.save(load, (error) =>
      setErrors((previous) => ({ ...previous, [id]: error })),
    )
    setSaving(undefined)

    if (saved && enabled) changed(id)
  }

  function test(id: ProviderCardId) {
    if (!canEdit()) return
    if (!health.cancel(id)) void health.check(id)
  }

  function button(
    id: ProviderCardId,
    label: string,
    action: () => void,
    disabled = false,
    active = false,
  ): ButtonProps {
    return {
      label: t(label),
      disabled,
      active,
      action: () => {
        select(id)
        action()
      },
    }
  }

  function testButton(id: ProviderCardId) {
    const checking = health.results()[id]?.phase === "checking"
    const label = checking
      ? "Cancel test"
      : id === "local"
        ? "Check catalog"
        : testLabel()
    const disabled = !canEdit() || (id !== "local" && !status(id)?.configured)

    return button(id, label, () => test(id), disabled)
  }

  function remoteActions(source: SuiteProviderStatus): ButtonProps[] {
    const { id, enabled, configured } = source
    const label = saving() === id ? "Saving…" : enabled ? "Disable" : "Enable"
    const actions: ButtonProps[] = [
      {
        ...button(
          id,
          label,
          () => void toggle(id),
          !canEdit() || (!enabled && !configured),
        ),
        tone: enabled ? "danger" : "success",
      },
    ]

    if (editable(id)) {
      actions.push(
        button(
          id,
          "Configure",
          () => configure(id),
          !canEdit(),
          id === "open-audio" || !configured,
        ),
      )
    }

    actions.push(testButton(id))

    return actions
  }

  function card(id: ProviderCardId, description: string): ProviderCardProps {
    const source = status(id)
    const actions = source
      ? remoteActions(source)
      : [
          button(
            id,
            connectLabel(),
            () => configure(id),
            !canEdit(),
            core().catalog !== "ready",
          ),
          button(id, "Import folder", importFolder, !canEdit()),
          testButton(id),
        ]

    return {
      id,
      actions,
      enabled: source ? source.enabled : core().catalog === "ready",
      title: source?.name ?? t("Local tracks"),
      description: t(description),
      statusLabel: source ? t(source.enabled ? "On" : "Off") : t("Catalog"),
      healthColor:
        health.results()[id]?.phase === "available"
          ? colors.success
          : colors.error,
      saveError: errors()[id] && t(errors()[id]!),
      selected: selected() === id,
      select: () => select(id),
    }
  }

  function shortcut(key: string) {
    const id = selected()
    switch (key) {
      case "up":
        move(-1)
        return true
      case "down":
        move(1)
        return true
      case "l":
        void toggle(id)
        return true
      case "t":
        test(id)
        return true
      case "e":
        configure(id)
        return true
      case "i":
        if (id === "local") importFolder()
        return true
      default:
        return false
    }
  }

  return {
    card,
    shortcut,
    setScroll,
    changed,
    reset,
    error: () => core().providerError ?? core().discovery.error,
  }
}
