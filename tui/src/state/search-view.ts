import { createMemo } from "solid-js"
import { libraryLabels } from "../constants/search"
import { countLabel, matchCount, singleLine, trackDisplay } from "../format"
import type { MusicCore } from "../types/core"
import type { SearchTab, Tab } from "../types/tui"
import type { SearchViewOptions } from "../types/search-view"
import { createTrackList } from "./track-list"

function isSearchTab(tab: Tab): tab is SearchTab {
  return tab === "Discovery" || tab === "Library"
}

function discoveryNotice(source: MusicCore) {
  if (source.error && !source.discovery.settings.listenBrainz)
    return source.error
  if (source.hasExternalDiscovery || source.library.length) return ""
  return source.catalog === "missing" ? "No catalog yet." : "No tracks yet."
}

function discoveryHint(source: MusicCore) {
  const { model, listenBrainz } = source.discovery.settings
  if (model === "mert" || model === "mert-mixed" || model === "hybrid")
    return "Select a track in Library"
  if (model !== "metadata") return "Describe the sound"
  if (!source.library.length && listenBrainz) return "Genre or tag"
}

export function createSearchView({
  core,
  tab,
  search,
  layout,
  reloading,
  t,
}: SearchViewOptions) {
  const size = layout.search
  const searchTab = createMemo(() => {
    const current = tab()
    return isSearchTab(current) ? current : undefined
  })
  const infoTab = createMemo(() => {
    const current = tab()
    return current === "Memory" || current === "Settings" ? current : undefined
  })

  const library = () => searchTab() === "Library"
  const page = () => (library() ? "Library" : "Discovery")
  const kind = () => (library() ? search.kind() : "track")
  const category = () => libraryLabels[kind()]
  const view = () => search.views[page()]
  const pending = () => search.pending[page()]
  const rows = createMemo(() => {
    if (!searchTab() || pending()) return []
    return (
      view().results ?? (library() && kind() === "track" ? core().library : [])
    )
  })

  const list = createTrackList(rows)
  const details = createMemo(() => {
    const track = list.chosen()
    return track && trackDisplay(track, kind(), t)
  })
  const hasTrack = () => kind() === "track" && Boolean(list.chosen())
  const canAddTrack = () => !core().error && !reloading()
  const canResetDiscovery = () =>
    Boolean(search.lastDiscovery() || search.views.Discovery.submitted)
  const showConnectCatalog = () =>
    searchTab() === "Discovery" &&
    !reloading() &&
    !pending() &&
    !rows().length &&
    core().catalog !== "ready" &&
    !core().hasExternalDiscovery

  function emptyMessage() {
    if (view().submitted) return t("No matches")
    return t(library() ? category().empty : discoveryNotice(core()))
  }

  function notice() {
    if (reloading())
      return t(library() ? "Refreshing library…" : "Reloading catalog…")
    if (pending()) return (!library() && search.progress()) || t("Searching…")
    if (view().notice) return t(view().notice)
    return rows().length ? "" : emptyMessage()
  }

  const shortLabel = () => t(library() ? "Filter" : "Search")
  const searchTitle = () => t(library() ? "Filter library" : "Search tracks")
  const submitLabel = () => (size.compact() ? t("Find") : shortLabel())
  const optionLabel = () => {
    if (library()) return t(category().title)
    return t(size.compact() ? "More" : "Options")
  }
  const reference = () =>
    !library() && search.lastDiscovery()?.request.referenceId

  function fieldHint() {
    if (!size.framed()) return searchTitle()
    if (kind() !== "track") return t(category().column)
    const hint = !library() && discoveryHint(core())
    if (hint) return t(hint)
    return t(
      size.fullHeader() ? "Title, artist, album or genre" : "Title or artist",
    )
  }

  function searchPlaceholder() {
    if (reference()) return singleLine(view().submitted)
    // Leave one cell in the field and a gap before each button.
    const available =
      size.innerWidth() -
      3 -
      4 * size.controlPadding() -
      submitLabel().length -
      optionLabel().length
    const hint = fieldHint()
    return Bun.stringWidth(hint) <= available ? hint : shortLabel()
  }

  function submittedLabel() {
    const { submitted, query } = view()
    if (query === submitted || (!query && reference())) return ""
    return singleLine(submitted)
  }

  function resultCount() {
    const count = rows().length
    if (view().submitted) return t(matchCount(count))
    if (kind() === "track") return t(countLabel(count, "track"))
    return String(count)
  }

  function resultTitle() {
    if (view().submitted) return t("Results")
    return t(kind() === "track" ? "Catalog" : category().title)
  }

  return {
    list,
    searchTab,
    infoTab,
    view,
    library,
    details,
    sidebarTrack: () => (size.sidebar() ? details() : undefined),
    canAddTrack,
    query: () => view().query,
    searchTitle,
    submitLabel,
    optionLabel,
    searchPlaceholder,
    notice,
    resultCount,
    resultTitle,
    compactSummary: () =>
      kind() === "track"
        ? resultCount()
        : `${t(category().title)} · ${resultCount()}`,
    submittedLabel,
    titleColumn: () => t(category().column),
    showArtist: () => kind() !== "artist" && size.showArtist(),
    showTime: () => kind() === "track" && size.showTime(),
    showCount: () => kind() !== "track" && size.showArtist(),
    canLikeTrack: () =>
      !library() && Boolean(search.lastDiscovery()?.searchId && list.chosen()),
    canResetDiscovery,
    showConnectCatalog,
    showLibraryActions: () => library() && canAddTrack(),
    canSearchByTrack: () => library() && canAddTrack() && hasTrack(),
    hasTrack,
  }
}
