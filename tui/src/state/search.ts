import { createSignal, onCleanup } from "solid-js"
import { createStore } from "solid-js/store"
import { historyLimit, searchTabs } from "../constants/tui"
import { countLabel, errorMessage, matchCount, singleLine } from "../format"
import type { Accessor } from "solid-js"
import type { MusicCore } from "../types/core"
import type { DiscoveryRun, SearchHistoryEntry, SearchStatus, SearchTab, SearchView } from "../types/tui"

function emptyResults() {
  return { submitted: "", results: undefined, notice: "" }
}

function newSearchView(): SearchView {
  return { query: "", ...emptyResults() }
}

export function createSearchState(core: Accessor<MusicCore>) {
  const [views, setViews] = createStore({ Discovery: newSearchView(), Library: newSearchView() })
  const [pending, setPending] = createSignal(false)
  const [history, setHistory] = createSignal<SearchHistoryEntry[]>([])
  const [lastDiscovery, setLastDiscovery] = createSignal<DiscoveryRun>()

  let request: AbortController | undefined

  function cancel() {
    request?.abort()
    request = undefined
    setPending(false)
  }

  onCleanup(cancel)

  function clearResults() {
    for (const page of searchTabs) setViews(page, emptyResults())
    setLastDiscovery(undefined)
  }

  function setQuery(page: SearchTab, value: string) {
    setViews(page, "query", value)
  }

  async function run(page: SearchTab, query: string, resetSelection: () => void) {
    const allowOnline = page === "Discovery" && core().discovery.settings.listenBrainz
    if (!query || (!allowOnline && core().catalog !== "ready")) {
      setViews(page, emptyResults())
      resetSelection()
      return
    }

    const controller = new AbortController()
    request = controller
    setPending(true)

    try {
      if (page === "Discovery") {
        const { results, warnings, stats, model, providers } = await core().search({ text: query, signal: controller.signal })

        if (request !== controller) return

        setViews(page, { submitted: query, results, notice: warnings.map(singleLine).join(" · ") })
        setLastDiscovery({ query, stats, model, providers })

        setHistory((entries) => [
          { query, count: results.length },
          ...entries.filter((entry) => entry.query !== query),
        ].slice(0, historyLimit))
      } else {
        const results = await core().filter(query, controller.signal)

        if (request !== controller) return

        setViews(page, { submitted: query, results, notice: "" })
      }

      resetSelection()
    } catch (error) {
      if (request !== controller) return

      setViews(page, { submitted: query, results: [], notice: errorMessage(error) })
      resetSelection()
    } finally {
      if (request === controller) {
        request = undefined
        setPending(false)
      }
    }
  }

  return { views, pending, history, lastDiscovery, cancel, clearResults, setQuery, run }
}

export function searchTableLabel(core: MusicCore, page: SearchTab, view: SearchView, options: SearchStatus) {
  if (options.reloading) return page === "Library" ? "Refreshing library…" : "Reloading catalog…"
  if (options.pending) return "Searching Music Core…"

  if (view.notice) return view.notice
  if (view.results?.length === 0) return "No matches. Try another query."
  if (view.submitted) return `${matchCount(options.count)} · ${singleLine(view.submitted)}`

  const trackCount = core.library.length
  if (page === "Library") return trackCount ? countLabel(trackCount, "track") : "No tracks yet."

  if (core.discovery.settings.listenBrainz && !trackCount) return 'Try "ambient" or "jazz" with ListenBrainz.'
  if (core.error) return core.error
  if (core.catalog === "missing") return "No catalog yet."
  if (!trackCount) return "No tracks yet."

  return "Search by title, artist, album or genre."
}
