import { MouseButton } from "@opentui/core"
import type { MouseEvent } from "@opentui/core"

export function onLeftClick(action: () => void) {
  return (event: MouseEvent) => {
    if (event.button === MouseButton.LEFT) action()
  }
}
