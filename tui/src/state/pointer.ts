import { createSignal } from "solid-js"
import { colors } from "../constants/tui"
import type { ButtonProps } from "../types/tui"
import { MouseButton } from "@opentui/core"
import type { MouseEvent } from "@opentui/core"

export function onLeftClick(action: () => void, preventDefault = false) {
  return (event: MouseEvent) => {
    if (event.button !== MouseButton.LEFT) return

    if (preventDefault) event.preventDefault()
    action()
  }
}

export function createButtonState(props: ButtonProps) {
  const [hover, setHover] = createSignal(false)
  function background() {
    if (props.disabled) return colors.background
    if (props.active) return colors.accent
    return hover() ? colors.selection : colors.panel
  }
  return {
    background,
    foreground: () => props.disabled ? colors.muted : props.active ? colors.background : colors.text,
    keyColor: () => props.active ? colors.background : colors.accent,
    enter: () => setHover(true),
    leave: () => setHover(false),
    press: onLeftClick(() => { if (!props.disabled) props.action() }, true),
  }
}
