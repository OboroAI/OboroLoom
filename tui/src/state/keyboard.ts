import type { KeyEvent } from "@opentui/core"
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

function handlePanelKey(name: string, actions: KeyboardActions) {
  if (actions.overlay()) return actions.overlay() === "track" && actions.trackShortcut(name)
  if (handleCatalogShortcut(name, actions) || actions.setupShortcut(name)) return true
  if (!actions.searchTab()) return false

  switch (name) {
    case "up": case "k": actions.move(-1); return true
    case "down": case "j": actions.move(1); return true
    case "pageup": actions.move(-actions.pageSize()); return true
    case "pagedown": actions.move(actions.pageSize()); return true
    case "return": actions.openTrack(); return true
    default: return false
  }
}

function handleNavigationKey(key: KeyEvent, actions: KeyboardActions) {
  if (/^[1-6]$/.test(key.name)) {
    actions.navigate(tabs[Number(key.name) - 1])
    return true
  }
  if (key.name === "left" || key.name === "right") {
    actions.cycle(key.name === "left" ? -1 : 1)
    return true
  }
  if (key.name === "q") { actions.quit(); return true }
  switch (key.sequence) {
    case "?": actions.toggleHelp(); return true
    case "/": actions.focusSearch(); return true
    default: return false
  }
}

function handleControlKey(key: KeyEvent, actions: KeyboardActions) {
  if (key.ctrl && key.name === "c") {
    actions.quit()
    return true
  }
  if (key.name === "escape") {
    actions.escape()
    return true
  }
  if (key.name !== "tab") return false

  const offset = key.shift ? -1 : 1
  if (actions.setupEditor.isOpen()) actions.setupEditor.cycleField(offset)
  else actions.cycle(offset)
  return true
}

export function useTuiKeyboard(actions: KeyboardActions) {
  useKeyboard(key => {
    if (handleControlKey(key, actions)) {
      key.preventDefault()
      return
    }
    if (actions.setupEditor.isOpen() || actions.editing() || key.ctrl || key.meta || key.super) return
    if (handleNavigationKey(key, actions) || handlePanelKey(key.name, actions)) key.preventDefault()
  })
}
