import type { ScrollBoxRenderable } from "@opentui/core"
import { createEffect, createMemo, createSignal, on } from "solid-js"
import { prepareWeights, verifyLocalAnalyzer } from "../audio-setup"
import { removeModel } from "../model-installation"
import { modelActionSymbols } from "../constants/model-installation"
import { modelEngine, modelRuntimeFields } from "../constants/models"
import { colors } from "../constants/tui"
import { singleLine } from "../format"
import type { ModelCardDefinition, ModelsStateOptions } from "../types/models"
import type { ButtonProps, SettingsCardProps } from "../types/tui"
import type { AcousticModel } from "../types/discovery"
import { createModelHealth } from "./model-health"
import { createModelDownloads } from "./model-downloads"
import { createModelStorage } from "./model-storage"
import { createModelRemoval } from "./model-removal"

export function createModelsState({
  setup,
  availability,
  active,
  t,
  releaseModels,
  beforeRemoval,
}: ModelsStateOptions) {
  const [scroll, setScroll] = createSignal<ScrollBoxRenderable>()
  const canSelect = setup.canConfigure
  const health = createModelHealth({
    settings: setup.settings,
    availability,
    verify: (settings, model, signal) =>
      verifyLocalAnalyzer(settings, model, signal, availability()),
    download: prepareWeights,
    remove: async (settings, target, signal, progress) => {
      await releaseModels()
      return removeModel(settings, target, signal, progress)
    },
  })
  const removal = createModelRemoval({
    canRemove: canSelect,
    beforeOpen: beforeRemoval,
    remove: (target) => health.run(target, "remove"),
    t,
  })
  const downloads = createModelDownloads({
    health,
    t,
    confirmRemoval: removal.request,
  })
  const storageLabel = createModelStorage({
    settings: setup.settings,
    availability,
    tasks: health.tasks,
  })
  const modelAvailability = createMemo(availability)
  createEffect(
    on(modelAvailability, () => {
      removal.cancel()
      health.inspect()
    }),
  )

  createEffect(() => {
    const model = setup.activeModel()
    if (active())
      scroll()?.scrollChildIntoView(`model-${model}`, { align: "nearest" })
  })

  function card(definition: ModelCardDefinition): SettingsCardProps {
    const { id, title, description, status } = definition
    const selected = setup.activeModel() === id
    const actions: ButtonProps[] = [
      {
        label: t(selected ? "Selected" : "Use Mode"),
        action: () => setup.selectModel(id),
        active: selected,
        disabled: selected || !canSelect(),
      },
    ]

    if (id !== "metadata") {
      actions.push(checkButton(id))
    }

    return {
      id: `model-${id}`,
      title: t(title),
      description: t(description),
      selected,
      statusLabel: t(selected ? "Selected" : status),
      statusColor: selected ? colors.accent : colors.muted,
      healthColor:
        id === "metadata" || health.available(id)
          ? colors.success
          : colors.error,
      trailingAction: id === "metadata" ? undefined : modelAction(id),
      actions,
    }
  }

  function checkButton(id: AcousticModel): ButtonProps {
    const phase = health.results()[id]
    const pending = health.pending(id)
    const repair = health.downloaded(id) && !health.available(id)

    return {
      label: t(
        phase === "checking"
          ? "Checking model…"
          : repair
            ? "Set up"
            : "Check model",
      ),
      action: () => health.run(id, repair ? "install" : "check"),
      disabled: !canSelect() || (pending?.kind !== "check" && Boolean(pending)),
    }
  }

  function modelAction(id: AcousticModel): ButtonProps {
    const pending = health.pending(id)
    const installing = pending && pending.kind !== "check"
    const downloaded = health.downloaded(id)
    const symbol = downloaded
      ? modelActionSymbols.remove
      : modelActionSymbols.install

    return {
      label: installing
        ? modelActionSymbols.cancel
        : `${symbol} ${storageLabel(id, downloaded)}`,
      action: () => {
        if (installing) health.cancel(id)
        else if (downloaded) removal.request(id)
        else health.run(id, "install")
      },
      disabled: !canSelect() || (downloaded && pending?.kind === "check"),
    }
  }

  const runtimeRows = createMemo(() => [
    {
      label: t("Engine"),
      value: modelEngine,
      description: t("Runs local neural models on the selected device."),
    },
    {
      label: t("Device"),
      value:
        setup.runtime().device === "mps" ? t("Apple GPU · Metal (MPS)") : "CPU",
      description: t(
        "CPU uses the processor; MPS uses the Mac GPU through PyTorch.",
      ),
    },
    ...modelRuntimeFields.map(({ key, label, description }) => ({
      label: t(label),
      value: singleLine(setup.runtime()[key]),
      description: t(description),
    })),
  ])

  return {
    card,
    available: health.available,
    downloads,
    removal,
    runtimeRows,
    setScroll,
    canSelect,
    cancel: health.cancelAll,
    translatorButton: (): ButtonProps => ({
      label: t(
        health.results().translator === "downloading"
          ? "Downloading…"
          : "Russian weights",
      ),
      action: () => health.run("translator", "install"),
      disabled: !canSelect(),
    }),
  }
}
