import type { BoxRenderable, ScrollBoxRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createSignal } from "solid-js"
import { layout } from "../constants/tui"
import type { ChoicePickerOptions } from "../types/choice-picker"
import type { ButtonProps } from "../types/tui"

export function createChoicePicker<T extends string>({
  choices,
  selected,
  enabled = () => true,
  canSelect,
  isOpen,
  error,
  save,
  close,
  t,
}: ChoicePickerOptions<T>) {
  const size = useTerminalDimensions()
  const [focus, setFocus] = createSignal<T | "close">(selected())
  const [scroll, setScroll] = createSignal<ScrollBoxRenderable>()
  const [contentHeight, setContentHeight] = createSignal(1)
  const targets = [...choices.map(({ id }) => id), "close"] as const

  const padded = () =>
    size().width >= layout.providerRoomyWidth &&
    size().height >= layout.providerDialogPaddingHeight
  const roomy = () =>
    padded() && size().height >= layout.providerStackedFormHeight

  createEffect(() => {
    if (isOpen()) setFocus(() => selected())
  })
  createEffect(() => {
    scroll()?.scrollChildIntoView(`choice-option-${focus()}`, {
      align: "nearest",
    })
  })

  async function select(id: T) {
    if (!enabled(id) || !canSelect()) return
    if (id !== selected()) await save(id)
    if (isOpen() && selected() === id) close()
  }

  function moveFocus(offset: number, skipUnavailable: boolean) {
    const steps = skipUnavailable
      ? targets.filter((id) => id === "close" || id === focus() || enabled(id))
      : targets
    setFocus(
      () =>
        steps[(steps.indexOf(focus()) + offset + steps.length) % steps.length],
    )
  }

  function key(name: string, shift: boolean) {
    if (["tab", "up", "down", "j", "k"].includes(name)) {
      const offset =
        name === "up" || name === "k" || (name === "tab" && shift) ? -1 : 1
      moveFocus(offset, name === "tab")
    } else if (name === "return") {
      const current = focus()
      if (current === "close") close()
      else void select(current)
    }
  }

  function option(id: T, title: string): ButtonProps {
    const checked = selected() === id
    const ready = enabled(id)

    return {
      label: `${checked ? "✓" : " "} ${t(title)}${ready ? "" : ` · ${t("Unavailable")}`}`,
      action: () => void select(id),
      active: focus() === id,
      disabled: !ready || !canSelect(),
      appearance: "shell",
    }
  }

  return {
    title: () => t(choices.find(({ id }) => id === selected())!.title),
    roomy,
    options: () =>
      choices.map(({ id, title, description }) => ({
        id,
        button: option(id, title),
        description: t(description),
      })),
    measureContent(this: BoxRenderable) {
      setContentHeight(this.height)
    },
    bodyHeight: () =>
      Math.max(
        1,
        Math.min(
          contentHeight(),
          size().height - (roomy() ? 10 : padded() ? 7 : 4) - (error() ? 2 : 0),
        ),
      ),
    closeFocused: () => focus() === "close",
    close,
    error,
    setScroll,
    key,
  }
}
