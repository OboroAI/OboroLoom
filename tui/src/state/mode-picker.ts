import type { ScrollBoxRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createSignal } from "solid-js"
import { modelCards } from "../constants/models"
import { layout } from "../constants/tui"
import type { DiscoveryModel } from "../types/discovery"
import type { ModePickerOptions } from "../types/mode-picker"
import type { ButtonProps } from "../types/tui"

export function createModePicker({
  setup,
  available,
  isOpen,
  close,
  t,
}: ModePickerOptions) {
  const size = useTerminalDimensions()
  const [focus, setFocus] = createSignal<DiscoveryModel | "close">("metadata")
  const [scroll, setScroll] = createSignal<ScrollBoxRenderable>()
  const enabled = (model: DiscoveryModel) =>
    model === "metadata" || available(model)
  const framed = () =>
    size().width >= layout.providerRoomyWidth &&
    size().height >= layout.providerDialogFrameHeight
  const roomy = () =>
    framed() && size().height >= layout.providerStackedFormHeight

  createEffect(() => {
    if (isOpen()) setFocus(setup.activeModel())
  })
  createEffect(() => {
    scroll()?.scrollChildIntoView(`mode-option-${focus()}`, {
      align: "nearest",
    })
  })

  async function select(model: DiscoveryModel) {
    if (!enabled(model) || !setup.canConfigure()) return
    if (model !== setup.activeModel()) await setup.configure({ model })
    if (isOpen() && setup.activeModel() === model) close()
  }

  function key(name: string, shift: boolean) {
    const choices = [
      ...modelCards.filter(({ id }) => enabled(id)).map(({ id }) => id),
      "close",
    ] as const
    if (["tab", "up", "down", "j", "k"].includes(name)) {
      const offset =
        name === "up" || name === "k" || (name === "tab" && shift) ? -1 : 1
      setFocus(
        choices[
          (choices.indexOf(focus()) + offset + choices.length) % choices.length
        ],
      )
    } else if (name === "return") {
      const current = focus()
      if (current === "close") close()
      else void select(current)
    }
  }

  function option(id: DiscoveryModel, title: string): ButtonProps {
    const selected = setup.activeModel() === id
    const ready = enabled(id)

    return {
      label: `${selected ? "✓" : " "} ${t(title)}${ready ? "" : ` · ${t("Unavailable")}`}`,
      action: () => void select(id),
      active: focus() === id,
      disabled: !ready || !setup.canConfigure(),
      appearance: "shell",
      width: Math.max(
        1,
        Math.min(size().width - 2, layout.providerSetupWidth) -
          (roomy() ? 6 : framed() ? 4 : 0) -
          1,
      ),
    }
  }

  return {
    options: () =>
      modelCards.map(({ id, title }) => ({ id, button: option(id, title) })),
    title: () =>
      t(modelCards.find(({ id }) => id === setup.activeModel())!.title),
    bodyHeight: () =>
      Math.max(
        1,
        Math.min(
          modelCards.length,
          size().height -
            (roomy() ? 10 : framed() ? 7 : 4) -
            (setup.error() ? 2 : 0),
        ),
      ),
    closeFocused: () => focus() === "close",
    setScroll,
    key,
  }
}
