import { createSearchView } from "./search-view"
import { createCatalogState } from "./catalog"
import { createProviderSetupView } from "./provider-setup"
import { useRenderer } from "@opentui/solid"
import { createSignal } from "solid-js"
import { translate } from "../language"
import { searchDepthChoices } from "../constants/discovery"
import { tabs } from "../constants/tui"
import { createChoicePicker } from "./choice-picker"
import { createDiscoverySetup } from "./discovery-setup"
import { createDiscoveryStart } from "./discovery-start"
import { createLibraryActions } from "./library-actions"
import { createInfoState } from "./info"
import { createMemoryState } from "./memory"
import { useTuiKeyboard } from "./keyboard"
import { useTuiLayout } from "./layout"
import { createNavigationState } from "./navigation"
import { createFooterState } from "./footer"
import { createHelpModal } from "./help-modal"
import { createProvidersState } from "./providers"
import { createModelsState } from "./models"
import { createModePicker } from "./mode-picker"
import { createSearchState } from "./search"
import { createSetupEditor } from "./setup-editor"
import type { MusicCore } from "../types/core"
import type { ProviderEditorId } from "../types/integrations"
import type { Overlay, Tab } from "../types/tui"
import type { StandardSetupForm } from "../types/setup"

export function createTuiState(initialCore: MusicCore) {
  const renderer = useRenderer()
  const catalog = createCatalogState(initialCore, {
    blocked: () => setup.saving() || setupEditor.isOpen(),
    beforeChange: () => {
      search.cancel()
      search.clearResults()
      list.reset()
    },
    afterChange: () => {
      actions.clear()
      void search.refreshMemory()
    },
    beforeReload: () => {
      search.cancel()
      setOverlay(undefined)
    },
    afterReload: () => providers.reset(),
  })

  const { core, reloading, apply: applyCore } = catalog
  const t = (label: string) =>
    translate(label, core().discovery.settings.language)
  const [tab, setTab] = createSignal<Tab>("Discovery")
  const [editing, setEditing] = createSignal(false)
  const [overlay, setOverlay] = createSignal<Overlay>()
  const navigation = createNavigationState({
    tab,
    navigate,
    blocked: () => modalOpen() || (setupEditor.busy() && setupEditor.isOpen()),
    leaveInput: () => setEditing(false),
    extraFooterRows: () => Number(footer.stacked()),
  })

  const layout = useTuiLayout(navigation)

  const search = createSearchState(core)
  const info = createInfoState(core, reloading, search.lastDiscovery)

  const searchOptions = {
    core,
    tab,
    search,
    layout,
    reloading,
    t,
  }
  const searchView = createSearchView(searchOptions)

  const { searchTab, view, list, canAddTrack } = searchView

  const setupEditor = createSetupEditor(
    core,
    (next, mode, provider) => {
      if (next !== core()) applyCore(next)
      if (provider) providers.changed(provider)
      else if (mode === "connect" || mode === "import" || mode === "add")
        providers.changed("local")
      if (mode === "add" || (mode === "import" && tab() !== "Providers"))
        navigate("Library")
    },
    (input) => actions.replay(input),
  )
  const actions = createLibraryActions({
    core,
    search,
    editor: setupEditor,
    tab,
    navigate,
    selected: list.chosen,
    resetSelection: list.reset,
  })
  const memory = createMemoryState(search, actions, t, layout.memory.compact)
  const setup = createDiscoverySetup(
    core,
    applyCore,
    () => reloading() || setupEditor.isOpen(),
  )
  const models = createModelsState({
    setup,
    availability: () => core().modelAvailability,
    t,
    active: () => tab() === "Models & Modes",
    beforeRemoval: dismiss,
    releaseModels: async () => {
      search.cancel()
      actions.cancel()
      await core().close()
    },
  })

  function dismiss() {
    models.removal.cancel()
    navigation.closeMenu()
    setEditing(false)
    setOverlay(undefined)
    setupEditor.close()
  }

  function navigate(next: Tab) {
    if (modalOpen() || (setupEditor.busy() && setupEditor.isOpen())) return

    if (next !== tab()) {
      list.reset()
      setTab(next)
      if (next === "Memory") void search.refreshMemory()
      if (
        next === "Library" &&
        core().providerStatus.some((p) => p.id === "navidrome" && p.enabled) &&
        !search.views.Library.results
      )
        void search.run("Library", "", list.reset)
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

  const {
    reload: reloadCatalog,
    reset: resetCatalog,
    showDefaultAction: showDefaultCatalogAction,
  } = catalog

  function openEditor(mode: StandardSetupForm) {
    if (reloading() || setup.saving() || setupEditor.isOpen()) return
    if (mode === "add" && !canAddTrack()) return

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

    if (
      page === "Discovery" &&
      (text.trim() || search.lastDiscovery()?.request.referenceId)
    )
      return actions.submit(text)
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

    if (!layout.search.sidebar()) setOverlay("track")
  }

  function openTrack() {
    if (list.chosen()) setOverlay("track")
  }

  function toggleHelp() {
    if (helpOpen()) return closeHelp()
    if (modalOpen() || setupEditor.isOpen()) return

    dismiss()
    helpModal.reset()
    setOverlay("help")
  }

  function escape() {
    if (models.removal.isOpen()) models.removal.cancel()
    else if (navigation.menuOpen()) navigation.closeMenu()
    else if (setupEditor.isOpen()) setupEditor.close()
    else if (editing()) setEditing(false)
    else if (overlay()) setOverlay(undefined)
    else if (
      !(tab() === "Models & Modes" && models.cancel()) &&
      !actions.cancel() &&
      searchTab()
    )
      search.cancel(searchTab())
  }

  function footerAction() {
    if (setupEditor.isOpen() || overlay() || navigation.menuOpen() || editing())
      escape()
    else toggleHelp()
  }

  const providers = createProvidersState({
    core,
    setup,
    openProvider,
    t,
    openCatalog: openConnectCatalog,
    openImport: () => openEditor("import"),
    testLabel: layout.providerTestLabel,
    connectLabel: layout.providerConnectLabel,
    scrollAlignment: layout.providerScrollAlignment,
  })

  const runtimeOpen = () => setupEditor.mode() === "audio"
  const setupModalOpen = () =>
    setupEditor.isOpen() && (tab() === "Providers" || runtimeOpen())
  const downloadsOpen = () => overlay() === "downloads"
  const modesOpen = () => overlay() === "modes"
  const depthOpen = () => overlay() === "depth"
  const helpOpen = () => overlay() === "help"
  const modalOpen = () =>
    setupModalOpen() ||
    downloadsOpen() ||
    modesOpen() ||
    depthOpen() ||
    helpOpen() ||
    models.removal.isOpen()

  const closeOverlay = () => setOverlay(undefined)
  function openPicker(next: "modes" | "depth") {
    if (modalOpen() || setupEditor.isOpen()) return

    dismiss()
    setOverlay(next)
  }

  const modePicker = createModePicker({
    setup,
    available: models.available,
    isOpen: modesOpen,
    close: closeOverlay,
    t,
  })
  const depthPicker = createChoicePicker({
    choices: searchDepthChoices,
    selected: setup.depth,
    canSelect: setup.canConfigure,
    isOpen: depthOpen,
    error: setup.error,
    save: (depth) => setup.configure({ depth }),
    close: closeOverlay,
    t,
  })

  const helpModal = createHelpModal()
  const closeHelp = closeOverlay

  const closeDownloads = closeOverlay
  const openDownloads = () => {
    if (setupEditor.isOpen()) return
    dismiss()
    models.downloads.open()
    setOverlay("downloads")
  }
  const footer = createFooterState({
    t,
    width: navigation.width,
    leadingWidth: () => models.downloads.buttonWidth,
    mode: modePicker.title,
    depth: depthPicker.title,
    back: () =>
      !modalOpen() &&
      Boolean(
        setupEditor.isOpen() || overlay() || navigation.menuOpen() || editing(),
      ),
  })

  const discoveryStart = createDiscoveryStart(
    searchOptions,
    memory.sections.searches,
    actions,
  )

  const providerSetup = createProviderSetupView(setupEditor, layout, t)

  const languageLabel = () =>
    t(
      core().discovery.settings.language === "ru"
        ? "Language · RU"
        : "Language · EN",
    )
  const toggleLanguage = () =>
    setup.configure({
      language: core().discovery.settings.language === "ru" ? "en" : "ru",
    })
  const quit = () => renderer.destroy()

  useTuiKeyboard({
    quit,
    escape,
    cycle,
    editing,
    toggleHelp,
    focusSearch,
    navigate,
    overlay,
    downloadKey: (name, shift) =>
      models.downloads.key(name, shift, closeDownloads),
    pickerKey: (name, shift) =>
      (depthOpen() ? depthPicker : modePicker).key(name, shift),
    helpKey: (name) => helpModal.key(name),
    removalOpen: models.removal.isOpen,
    removalKey: models.removal.key,
    navigation,
    tab,
    reloadCatalog,
    searchTab,
    move: list.move,
    pageSize: list.pageSize,
    openTrack,
    setupEditor,
    setupModalOpen,
    openConnectCatalog,
    openAddTrack,
    resetCatalog,
    setupShortcut: (key) =>
      (tab() === "Providers" && providers.shortcut(key)) ||
      (tab() === "Memory" && memory.shortcut(key)) ||
      discoveryStart.shortcut(key) ||
      actions.shortcut(key),
  })

  return {
    ...searchView,
    connectDemo: catalog.connectDemo,
    t,
    languageLabel,
    toggleLanguage,
    providers,
    models,
    modePicker,
    modesOpen,
    openModes: () => openPicker("modes"),
    depthPicker,
    depthOpen,
    openDepth: () => openPicker("depth"),
    helpModal,
    helpOpen,
    closeHelp,
    runtimeOpen,
    memory,
    discoveryStart,
    openSearchOptions: () =>
      searchView.library() ? actions.changeKind() : actions.openOptions(),
    searchSelected: () =>
      editing() || (!list.count() && !discoveryStart.recent().length),
    actions,
    search,
    openEditor,
    layout,
    navigation,
    footer,
    discoveryControlsDisabled: () => modalOpen() || !setup.canConfigure(),
    info,
    tab,
    overlay,
    editing,
    reloading,
    setupEditor,
    setup,
    openRuntime,
    openConnectCatalog,
    openAddTrack,
    resetCatalog,
    showDefaultCatalogAction,
    catalogActionError: catalog.error,
    setupModalOpen,
    modalOpen,
    downloadsOpen,
    openDownloads,
    closeDownloads,
    providerSetup,

    navigate,
    cycle,
    submit,
    setQuery,
    focusSearch,
    selectTrack,
    quit,
    reloadCatalog,
    footerAction,

    submitCurrentQuery: () => submit(view().query),
  }
}
