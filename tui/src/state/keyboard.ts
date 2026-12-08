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

function handleFocusKey(key: KeyEvent, actions: KeyboardActions) {
  const editor = actions.setupEditor
  if (
    editor.isOpen() &&
    editor.focusedAction() &&
    key.name === "return" &&
    !key.ctrl &&
    !key.meta &&
    !key.super
  ) {
    key.preventDefault()
    editor.submitFocused()
    return true
  }

  if (
    editor.isOpen() &&
    editor.selectFocused() &&
    !key.ctrl &&
    !key.meta &&
    !key.super &&
    (key.name === "return" || key.name === "left" || key.name === "right")
  ) {
    key.preventDefault()
    if (key.name === "return") void editor.submit()
    else editor.cycleFocusedOptions(key.name === "left" ? -1 : 1)
    return true
  }

  if (key.name !== "tab") return false
  key.preventDefault()
  const offset = key.shift ? -1 : 1

  if (editor.isOpen()) editor.cycleField(offset, actions.setupModalOpen())
  else actions.cycle(offset)

  return true
}

function handleAppShortcut(key: KeyEvent, actions: KeyboardActions) {
  const { name, sequence } = key

  if (/^[1-6]$/.test(name)) actions.navigate(tabs[Number(name) - 1])
  else if (name === "q") actions.quit()
  else if (sequence === "?") actions.toggleHelp()
  else if (sequence === "/") actions.focusSearch()
  else if (sequence === "[") actions.navigation.toggle()
  else if (name === "left" || name === "right")
    actions.cycle(name === "left" ? -1 : 1)
  else return false

  key.preventDefault()
  return true
}

function handleMenuKey(key: KeyEvent, actions: KeyboardActions) {
  key.preventDefault()
  if (key.ctrl || key.meta || key.super) return

  switch (key.name) {
    case "up":
    case "k":
      actions.navigation.move(-1)
      break
    case "down":
    case "j":
      actions.navigation.move(1)
      break
    case "tab":
      actions.navigation.move(key.shift ? -1 : 1)
      break
    case "left":
    case "right":
      actions.navigation.switchGroup()
      break
    case "return":
      actions.navigation.confirm()
      break
    default:
      handleAppShortcut(key, actions)
  }
}

function handleInterrupt(key: KeyEvent, actions: KeyboardActions) {
  if (key.ctrl && key.name === "c") actions.quit()
  else if (key.name === "escape") actions.escape()
  else return false

  key.preventDefault()
  return true
}

function handlesTextInput(key: KeyEvent, actions: KeyboardActions) {
  return (
    actions.setupEditor.isOpen() ||
    actions.editing() ||
    key.ctrl ||
    key.meta ||
    key.super
  )
}

function handleScreenKey(key: KeyEvent, actions: KeyboardActions) {
  if (actions.overlay()) return

  if (
    handleCatalogShortcut(key.name, actions) ||
    actions.setupShortcut(key.name)
  ) {
    key.preventDefault()
    return
  }

  if (actions.searchTab()) handleTrackKey(key.name, actions)
}

function handleModalKey(key: KeyEvent, actions: KeyboardActions) {
  if (actions.removalOpen()) {
    if (key.name !== "pageup" && key.name !== "pagedown") key.preventDefault()
    actions.removalKey(key.name)
    return true
  }
  if (actions.overlay() === "downloads") {
    key.preventDefault()
    actions.downloadKey(key.name, key.shift)
    return true
  }
  if (actions.overlay() === "modes" || actions.overlay() === "depth") {
    key.preventDefault()
    actions.pickerKey(key.name, key.shift)
    return true
  }
  if (actions.overlay() === "help") {
    key.preventDefault()
    actions.helpKey(key.name)
    return true
  }
  return false
}

export function useTuiKeyboard(actions: KeyboardActions) {
  useKeyboard((key) => {
    if (handleInterrupt(key, actions) || handleModalKey(key, actions)) return
    if (actions.navigation.menuOpen()) {
      handleMenuKey(key, actions)
      return
    }

    if (handleFocusKey(key, actions)) return
    if (handlesTextInput(key, actions)) return
    if (handleAppShortcut(key, actions)) return

    handleScreenKey(key, actions)
  })
}

function handleTrackKey(name: string, actions: KeyboardActions) {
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
}
