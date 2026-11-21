import { MouseButton } from "@opentui/core"
import type { MouseEvent } from "@opentui/core"

export function onLeftClick(action: () => void, preventDefault = false) {
  return (event: MouseEvent) => {
    if (event.button !== MouseButton.LEFT) return

    if (preventDefault) event.preventDefault()
    action()
  }
}
