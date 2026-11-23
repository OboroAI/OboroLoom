import { createMemo, createSignal, onCleanup } from "solid-js"
import type { Accessor } from "solid-js"
import {
  audioRuntime,
  prepareWeights,
  verifyLocalAnalyzer,
} from "../audio-setup"
import { modelChoices, searchDepths } from "../constants/discovery"
import { errorMessage, singleLine } from "../format"
import type { MusicCore } from "../types/core"
import type {
  DiscoveryModel,
  DiscoverySettings,
  DiscoveryToggle,
} from "../types/discovery"
import type { Tab } from "../types/tui"
import type { SetupArea, SetupJob } from "../types/setup"

export function createDiscoverySetup(
  core: Accessor<MusicCore>,
  apply: (next: MusicCore) => void,
  blocked: () => boolean,
) {
  const [saving, setSaving] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const [job, setJob] = createSignal<SetupJob>()
  const [audioMessage, setAudioMessage] = createSignal("")
  const settings = () => core().discovery.settings
  const runtime = createMemo(() => audioRuntime(settings()))
  const activeModel = () => settings().model
  const usesModel = () => activeModel() !== "metadata"
  const modelLabel = () =>
    modelChoices.find(({ id }) => id === activeModel())?.label
  const clearAudio = () => setAudioMessage("")
  const canConfigure = () => !saving() && !blocked()
  const canRunJob = () => !job() && canConfigure()

  onCleanup(() => job()?.controller.abort())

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
    if ((await save(() => core().configure(patch))) && patch.model) clearAudio()
  }

  const selectModel = (model: DiscoveryModel) => {
    if (job()?.area === "Model") return

    if (model !== activeModel() || core().discovery.error)
      void configure({ model })
  }

  const cycleDepth = () => {
    const index = searchDepths.indexOf(settings().depth)
    void configure({ depth: searchDepths[(index + 1) % searchDepths.length] })
  }

  async function run(
    area: SetupArea,
    label: string,
    task: (signal: AbortSignal) => Promise<string>,
    report: (message: string) => void = setAudioMessage,
  ) {
    if (!canRunJob()) return

    const controller = new AbortController()
    setJob({ area, controller })
    report(label)

    try {
      const message = await task(controller.signal)
      controller.signal.throwIfAborted()
      report(message)
    } catch (cause) {
      report(controller.signal.aborted ? "Cancelled" : errorMessage(cause))
    } finally {
      setJob(undefined)
    }
  }

  const verifyModel = () => {
    const model = activeModel()
    if (model !== "metadata") {
      return run("Model", "Checking model and decoder…", (signal) =>
        verifyLocalAnalyzer(settings(), model, signal),
      )
    }
  }

  const downloadWeights = () => {
    const model = activeModel()
    if (model !== "metadata") {
      return run("Model", "Preparing model weights…", (signal) =>
        prepareWeights(settings(), model, signal),
      )
    }
  }

  const downloadTranslator = () =>
    run("Model", "Preparing Russian translator…", (signal) =>
      prepareWeights(settings(), "translator", signal),
    )

  function cancel(tab: Tab) {
    const active = job()
    if (active?.area !== tab) return false

    active.controller.abort()

    return true
  }

  return {
    togglePreference: (key: DiscoveryToggle) =>
      configure({ [key]: !settings()[key] }),
    saving,
    settings,
    configure,
    save,
    run,
    audioMessage,
    selectModel,
    cycleDepth,
    verifyModel,
    downloadWeights,
    downloadTranslator,
    activeModel,
    usesModel,
    modelLabel,
    cancel,
    clearAudio,
    error: () => error() ?? core().discovery.error,
    running: (area: SetupArea) => job()?.area === area,
    canConfigure,
    canRunJob,
    waitingForAudio: () => usesModel() && !core().hasAudio,
    depthLabel: () => `d Depth · ${settings().depth}`,
    runtimeRows: createMemo(() => {
      const { python, modelCache, device, ffmpeg, ffprobe } = runtime()

      return [
        `Python · ${singleLine(python)}`,
        `Weights · ${singleLine(modelCache)}`,
        `Device · ${singleLine(device)}`,
        `FFmpeg · ${singleLine(ffmpeg)}`,
        `ffprobe · ${singleLine(ffprobe)}`,
      ]
    }),
  }
}
