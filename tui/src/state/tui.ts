import type { BoxRenderable } from "@opentui/core"
import { useKeyboard, useRenderer, useTerminalDimensions } from "@opentui/solid"
import { batch, createEffect, createMemo, createSignal, onCleanup } from "solid-js"
import { createStore } from "solid-js/store"
import { historyLimit, tabs } from "../constants/tui"
import { errorMessage, singleLine } from "../core"
import { countLabel } from "../format"
import type { MusicCore } from "../types/core"
import type { DiscoveryRun, SearchHistoryEntry, SearchTab, SearchView, Tab } from "../types/tui"

function isSearchTab(tab: Tab): tab is SearchTab {
  return tab === "Discovery" || tab === "Library"
}

const newSearchView = (): SearchView => ({ query: "", submitted: "", results: undefined, notice: "" })

function catalogLabel(core: MusicCore) {
  if (core.catalog === "error") return "Load error"
  if (core.catalog === "missing") return "File missing"
  return core.library.length ? countLabel(core.library.length, "track") : "Empty catalog"
}

export function createTuiState(initialCore: MusicCore) {
  const renderer = useRenderer()
  const size = useTerminalDimensions()
  const [core, setCore] = createSignal(initialCore)
  const [tab, setTab] = createSignal<Tab>("Discovery")
  const [editing, setEditing] = createSignal(false)
  const [overlay, setOverlay] = createSignal<"help" | "track">()
  const [pending, setPending] = createSignal(false)
  const [reloading, setReloading] = createSignal(false)
  const [history, setHistory] = createSignal<SearchHistoryEntry[]>([])
  const [lastDiscovery, setLastDiscovery] = createSignal<DiscoveryRun>()
  const [selected, setSelected] = createSignal(0)
  const [top, setTop] = createSignal(0)
  const [rowCount, setRowCount] = createSignal(1)
  const [views, setViews] = createStore({ Discovery: newSearchView(), Library: newSearchView() })
  let request: AbortController | undefined
  let list: BoxRenderable | undefined

  const wide = () => size().width >= 92 && size().height >= 13
  const fullTabs = () => size().width >= 68
  const compactTabs = () => size().width < 28 || (size().height < 10 && !fullTabs())
  const searchTab = () => { const page = tab(); return isSearchTab(page) ? page : undefined }
  const infoTab = () => { const page = tab(); return isSearchTab(page) ? undefined : page }
  const view = () => views[searchTab() ?? "Discovery"]
  const rows = createMemo(() => searchTab() ? view().results ?? (tab() === "Library" ? core().library : []) : [])
  const chosen = () => rows()[selected()]
  const visibleRows = createMemo(() => rows().slice(top(), top() + rowCount()))
  const catalogStatus = () => reloading() ? "Reloading catalog…" : catalogLabel(core())
  const providersUsed = () => lastDiscovery()?.providers
    .filter((provider) => provider.enabled)
    .map((provider) => singleLine(provider.name))
    .join(", ")

  function resetSelection() {
    setSelected(0)
    setTop(0)
  }

  createEffect(() => {
    const cursor = selected()
    const capacity = rowCount()
    const maxTop = Math.max(0, rows().length - capacity)
    setTop((current) => Math.min(maxTop, Math.max(cursor - capacity + 1, Math.min(current, cursor))))
  })

  function cancel() {
    request?.abort()
    request = undefined
    setPending(false)
  }
  onCleanup(cancel)

  function navigate(next: Tab) {
    if (next !== tab()) {
      cancel()
      resetSelection()
      setTab(next)
    }
    setEditing(false)
    setOverlay(undefined)
  }

  function cycle(offset: number) {
    navigate(tabs[(tabs.indexOf(tab()) + offset + tabs.length) % tabs.length])
  }

  function move(amount: number) {
    setSelected((index) => Math.max(0, Math.min(rows().length - 1, index + amount)))
  }

  function setQuery(value: string) {
    const page = searchTab()
    if (page) setViews(page, "query", value)
  }

  function clearResults(page: SearchTab) {
    setViews(page, { submitted: "", results: undefined, notice: "" })
  }

  async function reloadCatalog() {
    if (reloading()) return
    cancel()
    setOverlay(undefined)
    setReloading(true)
    const next = await core().reload()
    batch(() => {
      clearResults("Discovery")
      clearResults("Library")
      setLastDiscovery(undefined)
      resetSelection()
      setCore(next)
      setReloading(false)
    })
  }

  async function submit(text: string) {
    const page = searchTab()
    if (!page || reloading()) return
    cancel()
    setEditing(false)
    setOverlay(undefined)
    const query = text.trim()
    if (!query || core().catalog !== "ready") {
      clearResults(page)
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
        setHistory((entries) => [{ query, count: results.length }, ...entries.filter((entry) => entry.query !== query)].slice(0, historyLimit))
      } else {
        const results = await core().filter(query, controller.signal)
        if (request !== controller) return
        setViews(page, { submitted: query, results, notice: "" })
      }
      resetSelection()
    } catch (error) {
      if (request === controller) {
        setViews(page, { submitted: query, results: [], notice: errorMessage(error) })
        resetSelection()
      }
    } finally {
      if (request === controller) {
        request = undefined
        setPending(false)
      }
    }
  }

  function focusSearch() {
    if (!searchTab()) navigate("Discovery")
    setOverlay(undefined)
    setEditing(true)
  }

  function selectTrack(index: number) {
    setEditing(false)
    setSelected(index)
    if (!wide()) setOverlay("track")
  }

  function openHelp() {
    setEditing(false)
    setOverlay((current) => current === "help" ? undefined : "help")
  }

  const quit = () => renderer.destroy()

  useKeyboard((key) => {
    const { name } = key
    if (key.ctrl && name === "c") {
      key.preventDefault()
      quit()
      return
    }
    if (name === "escape") {
      key.preventDefault()
      if (editing()) setEditing(false)
      else if (overlay()) setOverlay(undefined)
      else cancel()
      return
    }
    if (name === "tab") {
      key.preventDefault()
      cycle(key.shift ? -1 : 1)
      return
    }
    if (editing() || key.ctrl || key.meta || key.super) return
    if (name === "q") quit()
    else if (key.sequence === "?") openHelp()
    else if (key.sequence === "/") { key.preventDefault(); focusSearch() }
    else if (/^[1-6]$/.test(name)) navigate(tabs[Number(name) - 1])
    else if (name === "left" || name === "right") {
      key.preventDefault()
      cycle(name === "left" ? -1 : 1)
    } else if (!overlay() && tab() === "Settings" && name === "r") void reloadCatalog()
    else if (!overlay() && searchTab()) {
      if (name === "up" || name === "k") move(-1)
      if (name === "down" || name === "j") move(1)
      if (name === "pageup") move(-rowCount())
      if (name === "pagedown") move(rowCount())
      if (name === "return" && chosen()) setOverlay("track")
    }
  })

  const tableLabel = () => {
    if (reloading()) return catalogStatus()
    if (pending()) return "Searching Music Core…"
    if (view().notice) return view().notice
    if (core().error) return core().error
    if (core().catalog === "missing") return "Load a catalog with --catalog <file>."
    if (!core().library.length) return "This catalog is empty."
    if (view().results?.length === 0) return "No matches. Try another query."
    if (view().submitted) return `${countLabel(rows().length, "match", "matches")} · ${singleLine(view().submitted)}`
    return tab() === "Library" ? catalogStatus() : "Search by title, artist, album or genre."
  }

  const footerHint = () => {
    if (overlay()) return "Esc back"
    if (size().width >= 53) return "Tab switch   / search   ↑↓ move"
    return size().width >= 26 ? "Tab / ↑↓" : "Tab /"
  }

  return {
    core, size, tab, overlay, editing, reloading, history, lastDiscovery, catalogStatus, providersUsed,
    wide, fullTabs, compactTabs, searchTab, infoTab, view, chosen, visibleRows, selected, top, tableLabel, footerHint,
    navigate, cycle, move, submit, setQuery, focusSearch, selectTrack, openHelp, quit, reloadCatalog,
    closeOverlay: () => setOverlay(undefined),
    setTrackList: (node: BoxRenderable) => { list = node },
    measureTrackList: () => setRowCount(Math.max(1, list?.height ?? 1)),
  }
}
