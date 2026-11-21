import { createMemo } from "solid-js"
import type { KeyCommand, TuiState } from "../types/tui"

export function createCommandBar(state: TuiState) {
  const key = (shortcut: string, label: string, action: () => void): KeyCommand =>
    ({ shortcut, label: state.t(label), action })
  const form = state.setupEditor
  function arrows(previous: () => void, next: () => void) {
    return [key("↑", "", previous), key("↓", "", next)]
  }

  function memoryCommands() {
    const selected = state.memory.selected()
    if (!selected) return []
    const commands = arrows(() => state.memory.shortcut("up"), () => state.memory.shortcut("down"))
    const primary = selected.commands?.find(command => command.key === "return")
    if (primary) commands.push(key("↵", primary.label, primary.run))
    return commands
  }

  function context() {
    if (form.isOpen()) return [key("Tab", "Next field", () => form.cycleField(1))]
    if (state.editing()) return [key("↵", "Search", state.submitCurrentQuery)]
    if (state.overlay()) return []
    if (state.tab() === "Memory") return memoryCommands()
    if (!state.list.chosen() && !state.browsingGenres()) return [key("/", "Search", state.focusSearch)]

    return [
      ...arrows(() => state.move(-1), () => state.move(1)),
      key("↵", state.browsingGenres() ? "Search" : "Details", state.openTrack),
    ]
  }

  return createMemo(() => {
    const editing = state.editing() || form.isOpen()
    const right = [
      editing || state.overlay() ? key("Esc", "Back", state.escape) : key("?", "Keys", state.toggleHelp),
      key(editing ? "^C" : "q", "Quit", state.quit),
    ]
    const left = context()
    const all = [...left, ...right]
    const used = () => all.reduce((sum, item) => sum + Bun.stringWidth(item.shortcut) + 2 +
      (item.label ? Bun.stringWidth(item.label) + 1 : 0), 0)

    for (const item of [right[1], ...left, right[0]]) {
      if (used() <= state.layout.width()) break
      item.label = ""
    }
    return { left, right }
  })
}
