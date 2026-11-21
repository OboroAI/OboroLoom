import { useTerminalDimensions } from "@opentui/solid"
import { createMemo } from "solid-js"
import { layout, tabs } from "../constants/tui"

export function useTuiLayout() {
  const size = useTerminalDimensions()
  const width = () => size().width
  const height = () => size().height

  return {
    width, height,
    fits: () => width() >= layout.minWidth && height() >= layout.minHeight,
    showDetails: () => width() >= layout.trackDetailsWidth && height() >= layout.trackDetailsHeight,
    showDuration: () => width() >= layout.trackDurationWidth,
    searchMargin: () => height() >= layout.searchMarginHeight ? 1 : 0,
    infoPadding: () => height() >= layout.infoPaddingHeight ? 1 : 0,
    searchLabel: () => width() >= layout.searchLabelWidth ? "Search ↵" : "↵",
    helpColumns: () => width() >= layout.helpColumnsWidth,
  }
}

export function createNavigation(width: () => number, t: (label: string) => string) {
  const items = createMemo(() => tabs.map((tab, index) => ({ tab, key: String(index + 1), label: t(tab) })))
  const tabsWidth = createMemo(() => items().reduce((total, item) => total + Bun.stringWidth(item.label) + 4, 2))
  const compact = () => width() < tabsWidth()

  return {
    items,
    compact,
    wordmark: () => compact() ? width() >= 38 : width() >= tabsWidth() + layout.wordmarkWidth,
  }
}
