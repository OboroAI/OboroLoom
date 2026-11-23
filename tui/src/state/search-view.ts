import { createMemo } from "solid-js"
import { createTrackList } from "./track-list"
import { searchTableLabel } from "./search"
import type { SearchTab, Tab } from "../types/tui"
import type { SearchViewOptions } from "../types/search-view"

function isSearchTab(tab: Tab): tab is SearchTab {
  return tab === "Discovery" || tab === "Library"
}

export function createSearchView({
  core,
  tab,
  search,
  layout,
  reloading,
  t,
}: SearchViewOptions) {
  const searchTab = createMemo(() => {
    const current = tab()
    return isSearchTab(current) ? current : undefined
  })

  const infoTab = createMemo(() => {
    const current = tab()
    return isSearchTab(current) ||
      current === "Providers" ||
      current === "Models & Modes"
      ? undefined
      : current
  })

  const view = () => search.views[searchTab() ?? "Discovery"]
  const rows = createMemo(() => {
    const page = searchTab()
    if (!page) return []

    return (
      search.views[page].results ?? (page === "Library" ? core().library : [])
    )
  })

  const list = createTrackList(rows)
  const sidebarTrack = () => (layout.showDetails() ? list.details() : undefined)
  const canAddTrack = () => !core().error && !reloading()
  const canResetDiscovery = () =>
    Boolean(search.lastDiscovery() || search.views.Discovery.submitted)
  const canLikeTrack = () =>
    Boolean(search.lastDiscovery()?.searchId && list.chosen())
  const showDiscoveryActions = () =>
    searchTab() === "Discovery" &&
    (search.pending.Discovery || canResetDiscovery())
  const showConnectCatalog = () =>
    searchTab() === "Discovery" &&
    !reloading() &&
    !search.pending.Discovery &&
    !rows().length &&
    core().catalog !== "ready" &&
    !core().hasExternalDiscovery

  function searchPlaceholder() {
    const compact = layout.compactSearch()
    if (tab() === "Library") return t(compact ? "Filter" : "Filter library")
    return t(compact ? "Search" : "Search tracks")
  }

  return {
    list,
    searchTab,
    infoTab,
    view,
    sidebarTrack,
    canAddTrack,
    query: () => view().query,
    searchPlaceholder,
    canLikeTrack,
    canResetDiscovery,
    showDiscoveryActions,
    showConnectCatalog,
    showLibraryActions: () => searchTab() === "Library" && canAddTrack(),
    canSearchByTrack: () => search.kind() === "track" && Boolean(list.chosen()),
    tableLabel: () =>
      t(
        searchTableLabel(core(), searchTab() ?? "Discovery", view(), {
          pending: search.pending[searchTab() ?? "Discovery"],
          progress:
            searchTab() === "Discovery"
              ? search.progress() || undefined
              : undefined,
          reloading: reloading(),
          count: rows().length,
        }),
      ),
  }
}
