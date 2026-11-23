import { createMemo, createSignal } from "solid-js"
import type { Accessor } from "solid-js"
import { audioRuntime } from "../audio-setup"
import { modelChoices, searchDepths } from "../constants/discovery"
import { errorMessage } from "../format"
import type { MusicCore } from "../types/core"
import type {
  DiscoveryModel,
  DiscoverySettings,
  DiscoveryToggle,
} from "../types/discovery"

export function createDiscoverySetup(
  core: Accessor<MusicCore>,
  apply: (next: MusicCore) => void,
  blocked: () => boolean,
) {
  const [saving, setSaving] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const settings = () => core().discovery.settings
  const runtime = createMemo(() => audioRuntime(settings()))
  const activeModel = () => settings().model
  const usesModel = () => activeModel() !== "metadata"
  const modelLabel = () =>
    modelChoices.find(({ id }) => id === activeModel())?.label
  const canConfigure = () => !saving() && !blocked()

  async function save(
    load: () => Promise<MusicCore>,
    report: (error?: string) => void = setError,
  ) {
    if (!canConfigure()) return

    setSaving(true)
    report(undefined)

    try {
      apply(await load())
      return true
    } catch (cause) {
      report(errorMessage(cause))
    } finally {
      setSaving(false)
    }
  }

  async function configure(patch: Partial<DiscoverySettings>) {
    await save(() => core().configure(patch))
  }

  const selectModel = (model: DiscoveryModel) => {
    if (model !== activeModel() || core().discovery.error)
      void configure({ model })
  }

  const cycleDepth = () => {
    const index = searchDepths.indexOf(settings().depth)
    void configure({ depth: searchDepths[(index + 1) % searchDepths.length] })
  }

  return {
    togglePreference: (key: DiscoveryToggle) =>
      configure({ [key]: !settings()[key] }),
    saving,
    settings,
    configure,
    save,
    selectModel,
    cycleDepth,
    activeModel,
    usesModel,
    modelLabel,
    error: () => error() ?? core().discovery.error,
    canConfigure,
    depthLabel: () => `Depth · ${settings().depth}`,
    runtime,
  }
}
