import { useRenderer } from "@opentui/solid"
import { batch, createMemo, createSignal } from "solid-js"
import { tabs } from "../constants/tui"
import { createInfoState } from "./info"
import { useTuiKeyboard } from "./keyboard"
import { useTuiLayout } from "./layout"
import { createSearchState, searchTableLabel } from "./search"
import { createTrackList } from "./track-list"
import type { MusicCore } from "../types/core"
import type { Overlay, SearchTab, Tab } from "../types/tui"

function isSearchTab(tab: Tab): tab is SearchTab {
  return tab === "Discovery" || tab === "Library"
}

export function createTuiState(initialCore: MusicCore) {
  const renderer = useRenderer()
  const layout = useTuiLayout()

  const [core, setCore] = createSignal(initialCore)
  const [tab, setTab] = createSignal<Tab>("Discovery")
  const [editing, setEditing] = createSignal(false)
  const [overlay, setOverlay] = createSignal<Overlay>()
  const [reloading, setReloading] = createSignal(false)

  const search = createSearchState(core)
  const info = createInfoState(core, reloading, search.history, search.lastDiscovery)

  const searchTab = createMemo(() => {
    const current = tab()
    return isSearchTab(current) ? current : undefined
  })

  const infoTab = createMemo(() => {
    const current = tab()
    return isSearchTab(current) ? undefined : current
  })

  const view = () => search.views[searchTab() ?? "Discovery"]
  const rows = createMemo(() => {
    const page = searchTab()
    if (!page) return []

    return search.views[page].results ?? (page === "Library" ? core().library : [])
  })

  const list = createTrackList(rows)

  function dismiss() {
    setEditing(false)
    setOverlay(undefined)
  }

  function navigate(next: Tab) {
    if (next !== tab()) {
      search.cancel()
      list.reset()
      setTab(next)
    }

    dismiss()
  }

  function cycle(offset: number) {
    navigate(tabs[(tabs.indexOf(tab()) + offset + tabs.length) % tabs.length])
  }

  function setQuery(value: string) {
    const page = searchTab()
    if (page) search.setQuery(page, value)
  }

  async function reloadCatalog() {
    if (reloading()) return

    search.cancel()
    setOverlay(undefined)
    setReloading(true)

    const next = await core().reload()

    batch(() => {
      search.clearResults()
      list.reset()
      setCore(next)
      setReloading(false)
    })
  }

  async function submit(text: string) {
    const page = searchTab()
    if (!page || reloading()) return

    search.cancel()
    dismiss()

    return search.run(page, text.trim(), list.reset)
  }

  function focusSearch() {
    if (!searchTab()) navigate("Discovery")

    setOverlay(undefined)
    setEditing(true)
  }

  function selectTrack(index: number) {
    setEditing(false)
    list.select(index)

    if (!layout.showDetails()) setOverlay("track")
  }

  function openTrack() {
    if (list.chosen()) setOverlay("track")
  }

  function toggleHelp() {
    setEditing(false)
    setOverlay((current) => current === "help" ? undefined : "help")
  }

  function escape() {
    if (editing()) setEditing(false)
    else if (overlay()) setOverlay(undefined)
    else search.cancel()
  }

  function footerAction() {
    if (overlay()) setOverlay(undefined)
    else toggleHelp()
  }

  const quit = () => renderer.destroy()

  useTuiKeyboard({
    quit, escape, cycle, editing, toggleHelp, focusSearch, navigate, overlay,
    tab, reloadCatalog, searchTab, move: list.move, pageSize: list.pageSize, openTrack,
  })

  return {
    layout, info, list, tab, overlay, editing, reloading, searchTab, infoTab,

    navigate, cycle, submit, setQuery, focusSearch, selectTrack, quit, reloadCatalog, footerAction,

    query: () => view().query,
    submitCurrentQuery: () => submit(view().query),
    searchPlaceholder: () => tab() === "Library" ? "Filter library" : "Search tracks",

    tableLabel: () => searchTableLabel(core(), searchTab() ?? "Discovery", view(), {
      pending: search.pending(), reloading: reloading(), catalogStatus: info.catalogStatus(), count: rows().length,
    }),

    footerHint: () => overlay() ? "Esc back" : layout.footerHint(),
    footerActionLabel: () => overlay() ? "Back" : "? keys",
  }
}
