import { createEffect, createMemo, createSignal } from "solid-js"
import type { ScrollBoxRenderable } from "@opentui/core"
import type { createLibraryActions } from "./library-actions"
import type { SearchRequest } from "../types/search"
import type { createSearchState } from "./search"

export function createMemoryState(
  search: ReturnType<typeof createSearchState>,
  actions: ReturnType<typeof createLibraryActions>,
) {
  const [position, setPosition] = createSignal(0)
  const rows = createMemo(() => [
    ...search.history().map((entry) => ({
      id: entry.id,
      request: entry.request,
      favorite: undefined,
    })),
    ...search.likes().map((entry) => ({
      id: `rating:${entry.searchId}:${entry.trackId}`,
      request: entry.request,
      favorite: entry,
    })),
  ])
  const selected = createMemo(
    () => rows()[Math.min(position(), rows().length - 1)],
  )
  const move = (amount: number) =>
    setPosition(Math.max(0, Math.min(rows().length - 1, position() + amount)))

  const canReplay = (request: SearchRequest) =>
    Boolean(
      request.text ||
        request.referenceId ||
        Object.values(request.preferences ?? {}).some(Boolean),
    )

  function withSelectedRequest(action: (request: SearchRequest) => void) {
    const row = selected()
    if (row && canReplay(row.request)) action(row.request)
  }

  function shortcut(key: string) {
    const row = selected()
    switch (key) {
      case "j":
      case "down":
        move(1)
        return true
      case "k":
      case "up":
        move(-1)
        return true
      case "return":
        withSelectedRequest(actions.replay)
        return true
      case "o":
        withSelectedRequest(actions.openOptions)
        return true
      case "p":
        if (row?.favorite) actions.play(row.favorite.track)
        return true
      case "y":
        actions.playQueue()
        return true
      case "d":
        if (row?.favorite)
          void search.rate(
            row.favorite.searchId,
            row.favorite.trackId,
            "remove",
          )
        return true
      default:
        return false
    }
  }
  let scroll: ScrollBoxRenderable | undefined
  createEffect(() => {
    const entry = selected()
    if (entry) scroll?.scrollChildIntoView(entry.id)
  })

  return {
    shortcut,
    selected,
    canReplay,
    setScroll: (node: ScrollBoxRenderable) => {
      scroll = node
    },
  }
}
