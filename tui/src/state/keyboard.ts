import { useKeyboard } from "@opentui/solid"
import { tabs } from "../constants/tui"
import type { KeyboardActions } from "../types/tui"

export function useTuiKeyboard(actions: KeyboardActions) {
  useKeyboard((key) => {
    const { name } = key

    if (key.ctrl && name === "c") {
      key.preventDefault()
      actions.quit()
      return
    }

    if (name === "escape") {
      key.preventDefault()
      actions.escape()
      return
    }

    if (name === "tab") {
      key.preventDefault()
      actions.cycle(key.shift ? -1 : 1)
      return
    }

    if (actions.editing() || key.ctrl || key.meta || key.super) return

    if (name === "q") {
      actions.quit()
      return
    }

    if (key.sequence === "?") {
      actions.toggleHelp()
      return
    }

    if (key.sequence === "/") {
      key.preventDefault()
      actions.focusSearch()
      return
    }

    if (/^[1-6]$/.test(name)) {
      actions.navigate(tabs[Number(name) - 1])
      return
    }

    if (name === "left" || name === "right") {
      key.preventDefault()
      actions.cycle(name === "left" ? -1 : 1)
      return
    }

    if (actions.overlay()) return

    if (actions.tab() === "Settings" && name === "r") {
      void actions.reloadCatalog()
      return
    }

    if (!actions.searchTab()) return

    switch (name) {
      case "up":
      case "k":
        actions.move(-1)
        break
      case "down":
      case "j":
        actions.move(1)
        break
      case "pageup":
        actions.move(-actions.pageSize())
        break
      case "pagedown":
        actions.move(actions.pageSize())
        break
      case "return":
        actions.openTrack()
        break
    }
  })
}
