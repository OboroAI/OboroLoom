import type { ScrollBoxRenderable } from "@opentui/core"
import { createEffect, createMemo, createSelector, createSignal, on } from "solid-js"
import { createMemorySections } from "./memory-sections"
import type { createLibraryActions } from "./library-actions"
import type { createSearchState } from "./search"

export function createMemoryState(search: ReturnType<typeof createSearchState>, actions: ReturnType<typeof createLibraryActions>) {
  const [position, setPosition] = createSignal(0)
  const [scroll, setScroll] = createSignal<ScrollBoxRenderable>()

  const sections = createMemorySections(search, actions)
  const rows = createMemo(() => sections().flatMap(group => group.rows))
  const index = () => Math.min(position(), rows().length - 1)
  const selected = createMemo(() => rows()[index()])
  const isSelected = createSelector(() => selected()?.id)

  function move(offset: number) {
    setPosition(Math.max(0, Math.min(rows().length - 1, index() + offset)))
  }

  function select(id: string) {
    setPosition(rows().findIndex(row => row.id === id))
  }

  createEffect(on(actions.details, entries => {
    if (entries.length) select("credit:0")
  }, { defer: true }))

  createEffect(on(actions.queue, entries => {
    if (entries.length) select(`queue:${entries[0].track.id}`)
  }, { defer: true }))

  function reveal() {
    const list = scroll()
    const row = selected()
    if (!list || list.isDestroyed || !row) return
    if (!index()) list.scrollTo(0)
    else list.scrollChildIntoView(row.id)
  }

  createEffect(reveal)

  function shortcut(key: string) {
    switch (key) {
      case "j": case "down": move(1); return true
      case "k": case "up": move(-1); return true
      case "pageup": move(-(scroll()?.viewport.height || 1)); return true
      case "pagedown": move(scroll()?.viewport.height || 1); return true
      case "home": setPosition(0); return true
      case "end": setPosition(Math.max(0, rows().length - 1)); return true
      case "y": if (actions.queue().length) actions.playQueue(); return true
    }

    const command = selected()?.commands?.find(item => item.key === key || item.alias === key)
    if (command) command.run()
    return Boolean(command)
  }

  return { sections, selected, isSelected, shortcut, select, setScroll, reveal }
}
