import { useTerminalDimensions } from "@opentui/solid"
import { fullTabGroups, layout, splitTabGroups } from "../constants/tui"
import type { Tab } from "../types/tui"

export function useTuiLayout() {
  const size = useTerminalDimensions()
  const width = () => size().width
  const height = () => size().height
  const fullTabs = () => width() >= layout.fullTabsWidth

  function footerHint(tab: Tab) {
    if (tab === "Providers") {
      if (width() >= layout.fullFooterWidth) return "l toggle   t test   ↑↓ scroll"
      return width() >= layout.compactFooterWidth ? "l / t   ↑↓" : "l / t"
    }

    if (width() >= layout.fullFooterWidth) return "Tab switch   / search   ↑↓ move"
    return width() >= layout.compactFooterWidth ? "Tab / ↑↓" : "Tab /"
  }

  return {
    fits: () => width() >= layout.minWidth && height() >= layout.minHeight,
    showDetails: () => width() >= layout.trackDetailsWidth && height() >= layout.trackDetailsHeight,
    showArtist: () => width() >= layout.trackArtistWidth,
    showDuration: () => width() >= layout.trackDurationWidth,

    compactTabs: () => width() < layout.compactTabsWidth || (height() < layout.compactTabsHeight && !fullTabs()),
    tabGroups: () => fullTabs() ? fullTabGroups : splitTabGroups,

    searchMargin: () => height() >= layout.searchMarginHeight ? 1 : 0,
    searchResultsMargin: () => height() >= layout.searchResultsMarginHeight ? 1 : 0,
    infoPadding: () => height() >= layout.infoPaddingHeight ? 1 : 0,

    searchLabel: () => width() >= layout.searchLabelWidth ? "Search ↵" : "↵",
    compactSearch: () => width() < layout.searchOptionsWidth,
    optionsLabel: () => width() >= layout.searchOptionsWidth ? "o Options" : "o",
    discoveryActionLabel: (label: string) => width() >= layout.discoveryActionsWidth ? label : label[0],
    libraryActionLabel: (label: string) => width() >= layout.libraryActionsWidth ? label : label[0],
    reloadLabel: () => width() >= layout.reloadLabelWidth ? "r Reload catalog" : "r Reload",
    providerColumns: () => width() >= layout.providerColumnsWidth,
    providerTestLabel: () => width() >= layout.providerActionLabelWidth ? "Test connection" : "Test",
    footerHint,
  }
}
