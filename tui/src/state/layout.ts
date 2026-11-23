import { useTerminalDimensions } from "@opentui/solid"
import { createMemo } from "solid-js"
import { providerCards } from "../constants/providers"
import { layout } from "../constants/tui"
import type { ContentViewport } from "../types/navigation"

export function useTuiLayout(viewport: ContentViewport) {
  const size = useTerminalDimensions()
  const width = viewport.contentWidth
  const height = viewport.contentHeight
  const roomyProviderSetup = () =>
    size().width >= layout.providerRoomyWidth &&
    size().height >= layout.providerStackedFormHeight
  const framedProviderDialog = () =>
    size().width >= layout.providerRoomyWidth &&
    size().height >= layout.providerDialogFrameHeight
  // The pane uses one cell on each side and the scrollbox reserves one for its scrollbar.
  const providerGridWidth = () => width() - 3
  const providerColumns = createMemo(() => {
    const columns = Math.floor(
      (providerGridWidth() + layout.providerGridGap) /
        (layout.providerMinCardWidth + layout.providerGridGap),
    )
    return Math.min(providerCards.length, Math.max(1, columns))
  })

  const providerRows = createMemo(() => {
    const columns = providerColumns()
    return Array.from(
      { length: Math.ceil(providerCards.length / columns) },
      (_, index) => providerCards.slice(index * columns, (index + 1) * columns),
    )
  })

  const providerCardWidth = () =>
    Math.floor(
      (providerGridWidth() - (providerColumns() - 1) * layout.providerGridGap) /
        providerColumns(),
    )
  const roomyProviderCards = () =>
    providerCardWidth() >= layout.providerMinCardWidth &&
    height() >= layout.providerRoomyHeight

  function providerSetupFieldRows(
    count: number,
    hasHint: boolean,
    hasError: boolean,
  ) {
    const roomy = roomyProviderSetup()
    const preferred = roomy ? 5 * count - 1 : count
    const modalRows = size().height - 2
    // Compact actions may wrap to two rows when translated.
    const frameRows = roomy ? 9 : framedProviderDialog() ? 5 : 3
    const hintRows = hasHint ? layout.providerSetupHintRows + 1 : 0
    const errorRows = hasError ? (roomy ? 3 : 2) : 0
    const available = modalRows - frameRows - hintRows - errorRows

    return Math.max(1, Math.min(preferred, available))
  }

  return {
    fits: () =>
      size().width >= layout.minWidth && size().height >= layout.minHeight,
    showDetails: () =>
      width() >= layout.trackDetailsWidth &&
      height() >= layout.trackDetailsHeight,
    showArtist: () => width() >= layout.trackArtistWidth,
    showDuration: () => width() >= layout.trackDurationWidth,

    searchMargin: () => (height() >= layout.searchMarginHeight ? 1 : 0),
    searchResultsMargin: () =>
      height() >= layout.searchResultsMarginHeight ? 1 : 0,
    infoPadding: () => (height() >= layout.infoPaddingHeight ? 1 : 0),

    searchLabel: () => (width() >= layout.searchLabelWidth ? "Search ↵" : "↵"),
    compactSearch: () => width() < layout.searchOptionsWidth,
    optionsLabel: () =>
      width() >= layout.searchOptionsWidth ? "o Options" : "o",
    discoveryActionLabel: (label: string) =>
      width() >= layout.discoveryActionsWidth ? label : label[0],
    libraryActionLabel: (label: string) =>
      width() >= layout.libraryActionsWidth ? label : label[0],
    reloadLabel: () =>
      width() >= layout.reloadLabelWidth ? "r Reload catalog" : "r Reload",
    providerRows,
    providerCardWidth,
    roomyProviderCards,
    roomyProviderSetup,
    framedProviderDialog,
    providerSetupFieldRows,
    providerScrollAlignment: () =>
      roomyProviderCards() ? ("nearest" as const) : ("start" as const),
    providerTestLabel: () =>
      providerCardWidth() >= layout.providerActionLabelWidth
        ? "Test connection"
        : "Test",
    providerConnectLabel: () =>
      providerCardWidth() >= layout.providerActionLabelWidth
        ? "Connect catalog"
        : "Connect",
  }
}
