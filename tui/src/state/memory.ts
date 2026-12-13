import type { ScrollBoxRenderable } from "@opentui/core"
import {
  createEffect,
  createMemo,
  createSelector,
  createSignal,
} from "solid-js"
import { colors } from "../constants/tui"
import { matchCount, singleLine } from "../format"
import { describeRequest } from "../search-input"
import type { MemoryCardDefinition, MemoryEntry } from "../types/memory"
import type { RatedEntry, SearchRequest } from "../types/search"
import type { createLibraryActions } from "./library-actions"
import type { createSearchState } from "./search"

function canReplay(request: SearchRequest) {
  return Boolean(
    request.text ||
      request.referenceId ||
      Object.values(request.preferences ?? {}).some(Boolean),
  )
}

export function createMemoryState(
  search: ReturnType<typeof createSearchState>,
  actions: ReturnType<typeof createLibraryActions>,
  t: (label: string) => string,
  compact: () => boolean,
) {
  const [position, setPosition] = createSignal(0)
  const [scroll, setScroll] = createSignal<ScrollBoxRenderable>()

  function requestActions(request: SearchRequest) {
    return [
      { label: t("Replay"), action: () => actions.replay(request) },
      { label: t("Options"), action: () => actions.openOptions(request) },
    ]
  }

  function remove(entry: RatedEntry) {
    void search.rate(entry.searchId, entry.trackId, "remove")
  }

  const searches = createMemo<MemoryEntry[]>(() =>
    search.history().map(({ id, request, results }) => ({
      id,
      request,
      title: singleLine(describeRequest(request)),
      count: t(matchCount(results.length)),
      actions: requestActions(request),
    })),
  )
  const likes = createMemo<MemoryEntry[]>(() =>
    search.likes().map((entry) => ({
      id: `rating:${entry.searchId}:${entry.trackId}`,
      request: entry.request,
      favorite: entry,
      title: `${singleLine(entry.track.title)} — ${singleLine(entry.track.artist)}`,
      actions: [
        {
          label: t(compact() ? "Play" : "Play / link"),
          action: () => actions.play(entry.track),
        },
        { label: t("Remove"), action: () => remove(entry) },
        ...(canReplay(entry.request) ? requestActions(entry.request) : []),
      ],
    })),
  )

  const sections = { searches, likes }
  const rows = createMemo(() => [...searches(), ...likes()])
  const index = () => Math.min(position(), rows().length - 1)
  const selected = () => rows()[index()]
  const move = (amount: number) =>
    setPosition(Math.max(0, Math.min(rows().length - 1, index() + amount)))

  function revealSelection() {
    const entry = selected()
    const box = scroll()
    if (!entry || !box) return

    // At minimum height a title and four wrapped actions can fill the viewport.
    const align = box.height <= entry.actions.length + 1 ? "start" : "nearest"
    box.scrollChildIntoView(entry.id, { align })
  }

  createEffect(revealSelection)

  function card(definition: MemoryCardDefinition) {
    const entries = sections[definition.id]()

    return {
      id: `memory-${definition.id}`,
      title: t(compact() ? definition.shortTitle : definition.title),
      statusLabel: String(entries.length),
      statusColor: entries.length ? colors.accent : colors.muted,
      selected: entries.includes(selected()),
    }
  }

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
        if (row?.favorite) remove(row.favorite)
        return true
      default:
        return false
    }
  }

  return {
    shortcut,
    sections,
    card,
    isSelected: createSelector(selected),
    select: (entry: MemoryEntry) => setPosition(rows().indexOf(entry)),
    queueTitle: () => t(compact() ? "Queue" : "Smart queue"),
    queueAction: () => t(compact() ? "Play all" : "Play queue"),
    detailsTitle: () => t(compact() ? "Details" : "Track details"),
    revealSelection,
    setScroll,
  }
}
