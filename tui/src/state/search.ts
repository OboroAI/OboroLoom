import { createSignal, onCleanup, onMount } from "solid-js"
import { createStore } from "solid-js/store"
import { searchTabs } from "../constants/tui"
import { countLabel, errorMessage, matchCount, singleLine } from "../format"
import { describeRequest } from "../search-input"
import type { Accessor } from "solid-js"
import type { MusicCore } from "../types/core"
import type {
  HistoryEntry,
  LibraryKind,
  RatedEntry,
  Rating,
  SearchRequest,
} from "../types/search"
import type {
  DiscoveryRun,
  SearchStatus,
  SearchTab,
  SearchView,
} from "../types/tui"

const emptyResults = () => ({ submitted: "", results: undefined, notice: "" })
const newView = (): SearchView => ({ query: "", ...emptyResults() })

export function createSearchState(core: Accessor<MusicCore>) {
  const [views, setViews] = createStore({
    Discovery: newView(),
    Library: newView(),
  })

  const [pending, setPending] = createStore({
    Discovery: false,
    Library: false,
  })

  const [history, setHistory] = createSignal<HistoryEntry[]>([])
  const [likes, setLikes] = createSignal<RatedEntry[]>([])
  const [lastDiscovery, setLastDiscovery] = createSignal<DiscoveryRun>()
  const [kind, setKind] = createSignal<LibraryKind>("track")
  const [progress, setProgress] = createSignal("")
  const [memoryNotice, setMemoryNotice] = createSignal("")
  const requests = new Map<SearchTab, AbortController>()
  let memoryRevision = 0

  async function refreshMemory() {
    const revision = ++memoryRevision
    try {
      const [runs, rated] = await Promise.all([
        core().history.list(),
        core().history.likes(),
      ])
      if (revision !== memoryRevision) return
      setHistory(runs)
      setLikes(rated)
      setMemoryNotice("")
    } catch (cause) {
      if (revision === memoryRevision) setMemoryNotice(errorMessage(cause))
    }
  }
  onMount(refreshMemory)
  onCleanup(() => {
    for (const request of requests.values()) request.abort()
  })

  function cancel(page?: SearchTab) {
    for (const current of page ? [page] : searchTabs) {
      const request = requests.get(current)
      if (!request) continue
      requests.delete(current)
      request.abort()
      setPending(current, false)
      setViews(current, "notice", "Cancelled")
    }
    if (page !== "Library") setProgress("")
  }

  function reset(page: SearchTab) {
    if (pending[page]) return
    setViews(page, newView())
    if (page === "Discovery") {
      setLastDiscovery(undefined)
      setProgress("")
    }
  }

  function clearResults() {
    for (const page of searchTabs) setViews(page, emptyResults())
    setLastDiscovery(undefined)
    setProgress("")
  }

  async function discover(request: SearchRequest, controller: AbortController) {
    const page = "Discovery"
    const result = await core().search({
      ...request,
      signal: controller.signal,
      onProgress(event) {
        if (requests.get(page) === controller)
          setProgress(
            `${event.message ?? event.stage ?? ""}${event.total ? ` · ${event.completed ?? 0}/${event.total}` : ""}`,
          )
      },
    })
    if (requests.get(page) !== controller) return
    const label = describeRequest(request)
    setViews(page, {
      submitted: label,
      results: result.results,
      notice: result.warnings.map(singleLine).join(" · "),
    })
    setLastDiscovery({
      query: label,
      normalizedText: result.query?.normalizedText,
      request: result.request ?? request,
      stats: result.stats,
      model: result.model,
      searchId: result.searchId,
      providers: result.providers,
    })
    void refreshMemory()
  }

  async function browse(query: string, controller: AbortController) {
    const results = await core().filter(query, controller.signal, kind())
    if (requests.get("Library") === controller)
      setViews("Library", { submitted: query, results, notice: "" })
  }

  async function run(
    page: SearchTab,
    query: string,
    resetSelection: () => void,
    snapshot?: SearchRequest,
  ) {
    cancel(page)
    setViews(page, emptyResults())
    if (page === "Discovery") setLastDiscovery(undefined)
    if (page === "Discovery" && !snapshot && !query) return

    const controller = new AbortController()
    requests.set(page, controller)
    setPending(page, true)
    resetSelection()
    try {
      if (page === "Discovery") {
        await discover(snapshot ?? { text: query }, controller)
      } else {
        await browse(query, controller)
      }
    } catch (error) {
      if (requests.get(page) === controller)
        setViews(page, {
          submitted: query,
          results: [],
          notice: errorMessage(error),
        })
    } finally {
      if (requests.get(page) === controller) {
        requests.delete(page)
        setPending(page, false)
      }
    }
  }

  async function rate(
    searchId: string,
    trackId: string,
    rating: Rating | "remove",
  ) {
    try {
      if (rating === "remove")
        await core().history.removeRating({ searchId, trackId })
      else await core().history.rate({ searchId, trackId, rating })
      await refreshMemory()
      setViews("Discovery", "notice", `Saved · ${rating}`)
    } catch (cause) {
      setMemoryNotice(errorMessage(cause))
      setViews("Discovery", "notice", errorMessage(cause))
    }
  }

  return {
    views,
    pending,
    history,
    likes,
    kind,
    setKind,
    progress,
    memoryNotice,
    refreshMemory,
    rate,
    lastDiscovery,
    cancel,
    reset,
    clearResults,
    run,
    setQuery: (page: SearchTab, value: string) =>
      setViews(page, "query", value),
  }
}

export function searchTableLabel(
  core: MusicCore,
  page: SearchTab,
  view: SearchView,
  options: SearchStatus,
) {
  if (options.reloading)
    return page === "Library" ? "Refreshing library…" : "Reloading catalog…"
  if (options.pending) return options.progress ?? "Searching Music Core…"
  if (view.notice) return view.notice
  if (view.results?.length === 0) return "No matches. Try another query."
  if (view.submitted)
    return `${matchCount(options.count)} · ${singleLine(view.submitted)}`
  if (page === "Library")
    return options.count ? countLabel(options.count, "track") : "No tracks yet."
  return discoveryPrompt(core)
}

function discoveryPrompt(core: MusicCore) {
  const trackCount = core.library.length
  if (core.discovery.settings.listenBrainz && !trackCount)
    return 'Try "ambient" or "jazz" with ListenBrainz.'
  if (core.error) return core.error
  if (core.hasExternalDiscovery)
    return "Search by title, artist, album or genre."
  if (core.catalog === "missing") return "No catalog yet."
  if (!trackCount) return "No tracks yet."
  return "Search by title, artist, album or genre."
}
