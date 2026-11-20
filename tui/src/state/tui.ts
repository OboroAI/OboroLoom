import { useRenderer } from "@opentui/solid"
import { batch, createMemo, createSignal, onCleanup } from "solid-js"
import { tabs } from "../constants/tui"
import { useDefaultCatalog } from "../core"
import { errorMessage } from "../format"
import { createDiscoverySetup } from "./discovery-setup"
import { createInfoState } from "./info"
import { useTuiKeyboard } from "./keyboard"
import { useTuiLayout } from "./layout"
import { createSearchState, searchTableLabel } from "./search"
import { createSetupEditor } from "./setup-editor"
import { handleSetupShortcut } from "./setup-shortcuts"
import { createTrackList } from "./track-list"
import type { MusicCore } from "../types/core"
import type { Overlay, SearchTab, SetupFormMode, Tab } from "../types/tui"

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
  const [catalogActionError, setCatalogActionError] = createSignal<string>()

  onCleanup(() => void core().close())

  const search = createSearchState(core)
  const info = createInfoState(core, reloading, search.history, search.lastDiscovery)

  const searchTab = createMemo(() => {
    const current = tab()
    return isSearchTab(current) ? current : undefined
  })

  const infoTab = createMemo(() => {
    const current = tab()
    return isSearchTab(current) || current === "Providers" ? undefined : current
  })

  const view = () => search.views[searchTab() ?? "Discovery"]
  const rows = createMemo(() => {
    const page = searchTab()
    if (!page) return []

    return search.views[page].results ?? (page === "Library" ? core().library : [])
  })

  const list = createTrackList(rows)
  const setupEditor = createSetupEditor(core, (next, mode) => {
    applyCore(next)
    if (mode === "add") navigate("Library")
    if (mode === "audio") setup.clearAudio()
  })
  const setup = createDiscoverySetup(core, applyCore, () => reloading() || setupEditor.isOpen())

  function dismiss() {
    setEditing(false)
    setOverlay(undefined)
    setupEditor.close()
  }

  function navigate(next: Tab) {
    if (setupEditor.busy() && setupEditor.isOpen()) return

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

  async function updateCatalog(load: () => Promise<MusicCore>) {
    if (reloading() || setup.saving() || setupEditor.isOpen()) return

    search.cancel()
    setOverlay(undefined)
    setCatalogActionError(undefined)
    setReloading(true)

    try {
      applyCore(await load())
    } catch (cause) {
      setCatalogActionError(errorMessage(cause))
    } finally {
      setReloading(false)
    }
  }

  const reloadCatalog = () => updateCatalog(core().reload)
  const showDefaultCatalogAction = () => !reloading() && core().source === "settings"
  const resetCatalog = () => {
    if (showDefaultCatalogAction()) void updateCatalog(() => useDefaultCatalog(core().discovery))
  }

  function applyCore(next: MusicCore) {
    const previous = core()

    batch(() => {
      search.cancel()
      search.clearResults()
      list.reset()
      setCore(next)
      setCatalogActionError(undefined)
    })

    void previous.close()
  }

  const canAddTrack = () => !core().error && !reloading()

  function openEditor(mode: SetupFormMode) {
    if (reloading() || setup.saving() || setupEditor.isOpen()) return
    if (mode === "add" && !canAddTrack()) return
    if (mode === "audio" && setup.running("Model")) return

    search.cancel()
    dismiss()
    setupEditor.open(mode)
  }

  const openConnectCatalog = () => openEditor("connect")
  const openAddTrack = () => openEditor("add")
  const openRuntime = () => openEditor("audio")
  const openSettings = () => navigate("Settings")
  const openProviders = () => navigate("Providers")

  async function submit(text: string) {
    const page = searchTab()
    if (!page || reloading() || setup.saving()) return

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
    if (setupEditor.isOpen()) setupEditor.close()
    else if (editing()) setEditing(false)
    else if (overlay()) setOverlay(undefined)
    else if (!setup.cancel(tab())) search.cancel()
  }

  function footerAction() {
    if (setupEditor.isOpen() || overlay()) escape()
    else toggleHelp()
  }

  function footerHint() {
    if (setupEditor.isOpen()) return "Tab fields"
    if (overlay()) return "Esc back"

    return layout.footerHint(tab())
  }

  const quit = () => renderer.destroy()

  useTuiKeyboard({
    quit, escape, cycle, editing, toggleHelp, focusSearch, navigate, overlay,
    tab, reloadCatalog, searchTab, move: list.move, pageSize: list.pageSize, openTrack,
    setupEditor, openConnectCatalog, openAddTrack, resetCatalog,
    setupShortcut: (key) => handleSetupShortcut(tab(), key, setup, openRuntime),
  })

  return {
    layout, info, list, tab, overlay, editing, reloading, searchTab, infoTab,
    setupEditor, setup, openRuntime, canAddTrack, openConnectCatalog, openAddTrack, openSettings, resetCatalog,
    showDefaultCatalogAction, catalogActionError,

    navigate, cycle, submit, setQuery, focusSearch, selectTrack, quit, reloadCatalog, footerAction,

    query: () => view().query,
    submitCurrentQuery: () => submit(view().query),
    searchPlaceholder: () => tab() === "Library" ? "Filter library" : "Search tracks",
    showSearchSettings: () => searchTab() === "Discovery" && !reloading() && !core().library.length,
    showProviderSetup: () => searchTab() === "Discovery" && !core().library.length && !setup.onlineEnabled(),
    openProviders,

    tableLabel: () => searchTableLabel(core(), searchTab() ?? "Discovery", view(), {
      pending: search.pending(), reloading: reloading(), count: rows().length,
    }),

    footerHint,
    footerActionLabel: () => setupEditor.isOpen() || overlay() ? "Back" : "? keys",
  }
}
