import { createSignal } from "solid-js"
import { colors } from "../constants/tui"
import type { ButtonProps } from "../types/tui"

export function createShellButtonState(props: ButtonProps) {
  const [hovered, setHovered] = createSignal(false)

  return {
    background: () => !props.disabled && hovered() ? colors.hover : props.active ? colors.fieldFocus : colors.background,
    foreground: () => props.disabled ? colors.muted : props.active ? colors.accent : colors.text,
    activate: () => { if (!props.disabled) props.action() },
    enter: () => setHovered(true),
    leave: () => setHovered(false),
  }
}
