import { useTerminalDimensions } from "@opentui/solid"
import { fullTabGroups, layout, splitTabGroups, tabs } from "../constants/tui"
import type { Tab } from "../types/tui"

export function numberedTabLabel(tab: Tab) {
  return `${tabs.indexOf(tab) + 1} ${tab}`
}

export function useTuiLayout() {
  const size = useTerminalDimensions()
  const width = () => size().width
  const height = () => size().height
  const fullTabs = () => width() >= layout.fullTabsWidth

  function footerHint() {
    if (width() >= layout.fullFooterWidth) return "Tab switch   / search   ↑↓ move"
    return width() >= layout.compactFooterWidth ? "Tab / ↑↓" : "Tab /"
  }

  return {
    fits: () => width() >= layout.minWidth && height() >= layout.minHeight,
    showHeaderStatus: () => width() >= layout.headerStatusWidth,
    showDetails: () => width() >= layout.trackDetailsWidth && height() >= layout.trackDetailsHeight,
    showDuration: () => width() >= layout.trackDurationWidth,

    compactTabs: () => width() < layout.compactTabsWidth || (height() < layout.compactTabsHeight && !fullTabs()),
    tabGroups: () => fullTabs() ? fullTabGroups : splitTabGroups,
    tabLabel: (tab: Tab) => fullTabs() ? numberedTabLabel(tab) : tab,

    searchMargin: () => height() >= layout.searchMarginHeight ? 1 : 0,
    infoPadding: () => height() >= layout.infoPaddingHeight ? 1 : 0,

    searchLabel: () => width() >= layout.searchLabelWidth ? "Search ↵" : "↵",
    reloadLabel: () => width() >= layout.reloadLabelWidth ? "r Reload catalog" : "r Reload",
    footerHint,
  }
}
