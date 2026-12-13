import { createMemo, createSignal } from "solid-js"
import { externalDiscoverySources } from "../constants/discovery"
import { discoveryGenres, recentSearchLimit } from "../constants/search"
import { singleLine } from "../format"
import type { Accessor } from "solid-js"
import type { MemoryEntry } from "../types/memory"
import type { SearchViewOptions } from "../types/search-view"
import type { createLibraryActions } from "./library-actions"

export function createDiscoveryStart(
  { core, search, layout, tab, t, reloading }: SearchViewOptions,
  searches: Accessor<MemoryEntry[]>,
  actions: ReturnType<typeof createLibraryActions>,
) {
  const [position, setPosition] = createSignal(0)
  const size = layout.search
  const idle = () =>
    tab() === "Discovery" &&
    !reloading() &&
    !search.pending.Discovery &&
    !search.views.Discovery.notice &&
    !search.views.Discovery.results

  const sources = createMemo(() => {
    if (!idle()) return
    const names = core()
      .providerStatus.filter(
        (item) =>
          item.configured &&
          item.enabled &&
          externalDiscoverySources.has(item.id),
      )
      .map((item) => singleLine(item.name))
    if (core().library.length) names.unshift(t("Local tracks"))
    const label = names.join(" · ")
    return Bun.stringWidth(label) + t("Search tracks").length + 3 <=
      size.innerWidth()
      ? label
      : undefined
  })

  const recent = createMemo(() => {
    if (!idle() || !size.framed()) return []
    const entries = new Map<string, MemoryEntry>()
    for (const entry of searches()) {
      if (!entries.has(entry.title)) entries.set(entry.title, entry)
      if (entries.size === recentSearchLimit) break
    }
    return [...entries.values()]
  })
  const index = () => Math.min(position(), recent().length - 1)
  const catalogGenres = createMemo(() => {
    const tags = new Set<string>()
    for (const track of core().library) {
      if (track.genre) tags.add(singleLine(track.genre))
      if (tags.size === discoveryGenres.length) break
    }
    return [...tags]
  })
  const genres = createMemo(() => {
    if (
      !idle() ||
      recent().length ||
      core().discovery.settings.model !== "metadata"
    )
      return []
    const choices =
      !catalogGenres().length && core().discovery.settings.listenBrainz
        ? discoveryGenres
        : catalogGenres()
    let remaining = size.innerWidth() - t("Genre").length
    return choices.filter((tag) => {
      const width = Bun.stringWidth(tag) + 3
      if (!tag || width > remaining) return false
      remaining -= width
      return true
    })
  })

  function shortcut(key: string) {
    if (!recent().length) return false
    if (key === "up" || key === "k") setPosition(Math.max(0, index() - 1))
    else if (key === "down" || key === "j")
      setPosition(Math.min(recent().length - 1, index() + 1))
    else if (key === "return") actions.replay(recent()[index()].request)
    else return false
    return true
  }

  return { sources, recent, index, genres, shortcut }
}
