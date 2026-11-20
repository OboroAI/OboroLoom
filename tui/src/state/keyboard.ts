import { useKeyboard } from "@opentui/solid"
import { tabs } from "../constants/tui"
import type { KeyboardActions } from "../types/tui"

function handleCatalogShortcut(name: string, actions: KeyboardActions) {
  const tab = actions.tab()
  if (name === "a" && (tab === "Settings" || tab === "Library")) {
    actions.openAddTrack()
    return true
  }

  if (tab !== "Settings") return false

  switch (name) {
    case "c":
      actions.openConnectCatalog()
      return true
    case "d":
      actions.resetCatalog()
      return true
    case "r":
      void actions.reloadCatalog()
      return true
    default:
      return false
  }
}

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
      const offset = key.shift ? -1 : 1

      if (actions.setupEditor.isOpen()) actions.setupEditor.cycleField(offset)
      else actions.cycle(offset)

      return
    }

    if (actions.setupEditor.isOpen() || actions.editing() || key.ctrl || key.meta || key.super) return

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

    if (handleCatalogShortcut(name, actions) || actions.setupShortcut(name)) {
      key.preventDefault()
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
