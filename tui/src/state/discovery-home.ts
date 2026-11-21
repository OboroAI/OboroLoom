import { createEffect, createMemo, createSignal } from "solid-js"
import type { ScrollBoxRenderable } from "@opentui/core"
import type { Accessor } from "solid-js"
import { countBarWidth, discoveryPickLimit, discoverySeedGenres } from "../constants/search-home"
import { singleLine } from "../format"
import type { MusicCore } from "../types/core"
import type { DiscoveryPick, LibraryPickCount } from "../types/music-view"
import type { SearchRequest } from "../types/search"
import type { createSearchState } from "./search"

function libraryPicks(core: MusicCore) {
  const field = core.library.some(track => track.genre?.trim()) ? "genre" : "artist"
  const counts = new Map<string, LibraryPickCount>()

  for (const track of core.library) {
    const name = singleLine(track[field] ?? "")
    if (!name) continue

    const key = name.toLowerCase()
    const entry = counts.get(key)
    if (entry) entry.count++
    else counts.set(key, { name, count: 1 })
  }

  const ranked = [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  const picks: DiscoveryPick[] = ranked.slice(0, discoveryPickLimit).map(({ name, count }) => ({
    name, count, meter: "━".repeat(Math.max(1, Math.round(countBarWidth * count / ranked[0].count))),
  }))

  return { title: field === "genre" ? "Browse genres" : "Browse artists", picks }
}

export function createDiscoveryHome(core: Accessor<MusicCore>, search: ReturnType<typeof createSearchState>,
  replay: (request: SearchRequest) => void) {
  const [position, setPosition] = createSignal(0)
  const [scroll, setScroll] = createSignal<ScrollBoxRenderable>()
  const collection = createMemo(() => {
    const current = core()
    if (current.library.length) return libraryPicks(current)

    const picks: DiscoveryPick[] = current.discovery.settings.listenBrainz
      ? discoverySeedGenres.map(name => ({ name })) : []
    return { title: "ListenBrainz genres", picks }
  })
  const picks = () => collection().picks
  const selected = () => Math.max(0, Math.min(position(), picks().length - 1))
  const active = () => !search.pending.Discovery && search.views.Discovery.results === undefined

  createEffect(() => {
    const node = scroll()
    const index = selected()
    if (node && !node.isDestroyed && active() && picks().length) node.scrollChildIntoView(`discovery-pick-${index}`)
  })

  function open(index = selected()) {
    const pick = picks()[index]
    if (pick) replay({ text: pick.name })
  }

  return { active, picks, selected, select: setPosition, setScroll, open, title: () => collection().title,
    move: (amount: number) => setPosition(Math.max(0, Math.min(picks().length - 1, selected() + amount))),
  }
}
