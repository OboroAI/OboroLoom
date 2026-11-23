import { useRenderer } from "@opentui/solid"
import { batch, createMemo, createSignal, onCleanup } from "solid-js"
import { translate } from "../language"
import { tabs } from "../constants/tui"
import { connectDemo, useDefaultCatalog } from "../core"
import { errorMessage } from "../format"
import { createDiscoverySetup } from "./discovery-setup"
import { createLibraryActions } from "./library-actions"
import { createInfoState } from "./info"
import { createMemoryState } from "./memory"
import { useTuiKeyboard } from "./keyboard"
import { useTuiLayout } from "./layout"
import { createNavigationState } from "./navigation"
import { createFooterState } from "./footer"
import { createProvidersState } from "./providers"
import { createSearchState, searchTableLabel } from "./search"
import { createSetupEditor } from "./setup-editor"
import { handleSetupShortcut } from "./setup-shortcuts"
import { createTrackList } from "./track-list"
import type { MusicCore } from "../types/core"
import type { ProviderEditorId } from "../types/integrations"
import type { Overlay, SearchTab, StandardSetupForm, Tab } from "../types/tui"

function isSearchTab(tab: Tab): tab is SearchTab {
  return tab === "Discovery" || tab === "Library"
}

export function createTuiState(initialCore: MusicCore) {
  const renderer = useRenderer()
  const [core, setCore] = createSignal(initialCore)
  const [tab, setTab] = createSignal<Tab>("Discovery")
  const [editing, setEditing] = createSignal(false)
  const [overlay, setOverlay] = createSignal<Overlay>()
  const [reloading, setReloading] = createSignal(false)
  const [catalogActionError, setCatalogActionError] = createSignal<string>()
  const navigation = createNavigationState({
    tab, navigate,
    blocked: () => providerModalOpen() || (setupEditor.busy() && setupEditor.isOpen()),
    leaveInput: () => setEditing(false),
  })
  const layout = useTuiLayout(navigation)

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
  const sidebarTrack = () => layout.showDetails() ? list.details() : undefined
  const setupEditor = createSetupEditor(core, (next, mode, provider) => {
    if (next !== core()) applyCore(next)
    if (provider) providers.changed(provider)
    else if (mode === "connect" || mode === "import" || mode === "add") providers.changed("local")
    if (mode === "add" || (mode === "import" && tab() !== "Providers")) navigate("Library")
    if (mode === "audio") setup.clearAudio()
  }, input => actions.replay(input))
  const actions = createLibraryActions(core, search, setupEditor, tab, navigate, list.chosen, list.reset)
  const memory = createMemoryState(search, actions)
  const setup = createDiscoverySetup(core, applyCore, () => reloading() || setupEditor.isOpen())

  function dismiss() {
    navigation.closeMenu()
    setEditing(false)
    setOverlay(undefined)
    setupEditor.close()
  }

  function navigate(next: Tab) {
    if (providerModalOpen() || (setupEditor.busy() && setupEditor.isOpen())) return

    if (next !== tab()) {
      list.reset()
      setTab(next)
      if (next === "Memory") void search.refreshMemory()
      if (next === "Library" && core().providerStatus.some(p => p.id === "navidrome" && p.enabled) && !search.views.Library.results) void search.run("Library", "", list.reset)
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
      providers.reset()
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
      actions.clear()
      void search.refreshMemory()
      setCatalogActionError(undefined)
    })

    void previous.close()
  }

  const canAddTrack = () => !core().error && !reloading()

  function openEditor(mode: StandardSetupForm) {
    if (reloading() || setup.saving() || setupEditor.isOpen()) return
    if (mode === "add" && !canAddTrack()) return
    if (mode === "audio" && setup.running("Model")) return

    dismiss()
    setupEditor.open(mode)
  }

  const openConnectCatalog = () => openEditor("connect")
  const openAddTrack = () => openEditor("add")
  const openRuntime = () => openEditor("audio")

  function openProvider(id: ProviderEditorId, name: string) {
    dismiss()
    setupEditor.openProvider(id, name)
  }

  async function submit(text: string) {
    const page = searchTab()
    if (!page || reloading() || setup.saving()) return

    dismiss()

    if (page === "Discovery" && (text.trim() || search.lastDiscovery()?.request.referenceId)) return actions.submit(text)
    return search.run(page, text.trim(), list.reset)
  }

  function focusSearch() {
    navigation.closeMenu()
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
    navigation.closeMenu()
    setEditing(false)
    setOverlay((current) => current === "help" ? undefined : "help")
  }

  function escape() {
    if (navigation.menuOpen()) navigation.closeMenu()
    else if (setupEditor.isOpen()) setupEditor.close()
    else if (editing()) setEditing(false)
    else if (overlay()) setOverlay(undefined)
    else if (!setup.cancel(tab()) && !actions.cancel() && searchTab()) search.cancel(searchTab())
  }

  function footerAction() {
    if (setupEditor.isOpen() || overlay() || navigation.menuOpen() || editing()) escape()
    else toggleHelp()
  }

  const t = (label: string) => translate(label, core().discovery.settings.language)
  const providers = createProvidersState({
    core, setup, openProvider, t, openCatalog: openConnectCatalog,
    openImport: () => openEditor("import"), testLabel: layout.providerTestLabel, connectLabel: layout.providerConnectLabel,
    scrollAlignment: layout.providerScrollAlignment,
  })
  const providerModalOpen = () => tab() === "Providers" && setupEditor.isOpen()
  const footer = createFooterState({
    t, width: navigation.width,
    back: () => Boolean(setupEditor.isOpen() || overlay() || navigation.menuOpen() || editing()),
  })
  const providerSetupFields = () => setupEditor.form()?.fields ?? []
  const providerSetupHint = () => layout.roomyProviderSetup() ? setupEditor.providerHint() : undefined
  const providerSetup = {
    fields: providerSetupFields,
    hint: providerSetupHint,
    fieldHeight: () => layout.providerSetupFieldRows(providerSetupFields().length,
      Boolean(providerSetupHint()), Boolean(setupEditor.error())),
    actionLabel: () => {
      const label = setupEditor.actionLabel() ?? ""
      if (layout.roomyProviderSetup()) return t(label)
      return t(label === "Save and enable" ? "Connect" : label === "Save settings" ? "Save" : label)
    },
  }

  const languageLabel = () => t(core().discovery.settings.language === "ru" ? "Language · RU" : "Language · EN")
  const toggleLanguage = () => setup.configure({ language: core().discovery.settings.language === "ru" ? "en" : "ru" })
  const canResetDiscovery = () => Boolean(search.lastDiscovery() || search.views.Discovery.submitted)
  const canLikeTrack = () => Boolean(search.lastDiscovery()?.searchId && list.chosen())
  const showDiscoveryActions = () => searchTab() === "Discovery" && (search.pending.Discovery || canResetDiscovery())
  const showConnectCatalog = () => searchTab() === "Discovery" && !reloading() && !search.pending.Discovery
    && !rows().length && core().catalog !== "ready" && !core().hasExternalDiscovery

  function searchPlaceholder() {
    const compact = layout.compactSearch()
    if (tab() === "Library") return t(compact ? "Filter" : "Filter library")
    return t(compact ? "Search" : "Search tracks")
  }
  const quit = () => renderer.destroy()

  useTuiKeyboard({
    quit, escape, cycle, editing, toggleHelp, focusSearch, navigate, overlay, navigation,
    tab, reloadCatalog, searchTab, move: list.move, pageSize: list.pageSize, openTrack,
    setupEditor, openConnectCatalog, openAddTrack, resetCatalog,
    setupShortcut: (key) => (tab() === "Providers" && providers.shortcut(key))
      || (tab() === "Memory" && memory.shortcut(key)) || actions.shortcut(key) || handleSetupShortcut(tab(), key, setup, openRuntime),
  })

  return {
    connectDemo: () => updateCatalog(() => connectDemo(core().discovery)),
    t, languageLabel, toggleLanguage, providers, memory, actions, search, openEditor, layout, navigation, footer, info, list, tab, overlay, editing, reloading, searchTab, infoTab,
    setupEditor, setup, openRuntime, canAddTrack, openConnectCatalog, openAddTrack, resetCatalog, sidebarTrack,
    showDefaultCatalogAction, catalogActionError,
    providerModalOpen, providerSetup,

    navigate, cycle, submit, setQuery, focusSearch, selectTrack, quit, reloadCatalog, footerAction,

    query: () => view().query,
    submitCurrentQuery: () => submit(view().query),
    searchPlaceholder,
    canLikeTrack, canResetDiscovery, showDiscoveryActions, showConnectCatalog,
    showLibraryActions: () => searchTab() === "Library" && canAddTrack(),
    canSearchByTrack: () => search.kind() === "track" && Boolean(list.chosen()),

    tableLabel: () => t(searchTableLabel(core(), searchTab() ?? "Discovery", view(), {
      pending: search.pending[searchTab() ?? "Discovery"], progress: searchTab() === "Discovery" ? search.progress() || undefined : undefined, reloading: reloading(), count: rows().length,
    })),

  }
}
