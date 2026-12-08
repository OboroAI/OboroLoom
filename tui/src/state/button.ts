import { createSignal } from "solid-js"
import { buttonTones, colors } from "../constants/tui"
import type { ButtonProps } from "../types/tui"

export function createButtonState(props: ButtonProps) {
  const [hovered, setHovered] = createSignal(false)
  const hover = () =>
    (props.appearance === "shell" || props.hoverable) && hovered()

  function controlBackground() {
    if (props.disabled) return colors.background
    if (props.active) return hover() ? colors.accentHover : colors.accent
    if (props.tone) {
      const tone = buttonTones[props.tone]

      return hover() ? tone.hover : tone.background
    }

    return hover() ? colors.hover : colors.panel
  }

  function background() {
    if (props.appearance !== "shell") return controlBackground()
    if (!props.disabled && hover()) return colors.hover

    return props.active ? colors.fieldFocus : colors.background
  }

  function foreground() {
    if (props.disabled) return colors.muted
    if (props.color) return props.color
    if (props.appearance === "shell")
      return props.active ? colors.accent : colors.text
    if (props.active || props.tone) return colors.background

    return props.hoverable ? colors.text : colors.muted
  }

  function activate() {
    if (!props.disabled) props.action()
  }

  return {
    background,
    foreground,
    descriptionColor: () =>
      props.active || hover() ? foreground() : colors.muted,
    activate,
    enter: () => setHovered(true),
    leave: () => setHovered(false),
  }
}
