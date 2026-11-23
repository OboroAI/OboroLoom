import { createSignal } from "solid-js"
import { modelRemovalDependents } from "../constants/model-installation"
import { modelCards } from "../constants/models"
import type { WeightTarget } from "../types/discovery"
import type { ModelRemovalOptions } from "../types/model-removal"

export function createModelRemoval(options: ModelRemovalOptions) {
  const [target, setTarget] = createSignal<WeightTarget>()
  const [confirmFocused, setConfirmFocused] = createSignal(false)
  const label = (id: WeightTarget) =>
    options.t(
      modelCards.find((model) => model.id === id)?.title ?? "Russian weights",
    )
  const cancel = () => setTarget(undefined)

  function request(id: WeightTarget) {
    if (!options.canRemove()) return

    options.beforeOpen()
    setConfirmFocused(false)
    setTarget(id)
  }

  function confirm() {
    const id = target()
    if (!id || !options.canRemove()) return

    cancel()
    options.remove(id)
  }

  function key(name: string) {
    if (["tab", "left", "right", "up", "down"].includes(name))
      setConfirmFocused((focused) => !focused)
    else if (name === "return") {
      if (confirmFocused()) confirm()
      else cancel()
    }
  }

  return {
    isOpen: () => target() !== undefined,
    title: () => (target() ? label(target()!) : ""),
    affected: () => {
      const id = target()
      if (!id) return ""

      return modelRemovalDependents[id]
        .filter((model) => model !== id)
        .map(label)
        .join(", ")
    },
    confirmFocused,
    canConfirm: options.canRemove,
    request,
    confirm,
    cancel,
    key,
  }
}
