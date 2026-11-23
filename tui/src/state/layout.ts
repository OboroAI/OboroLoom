import { useTerminalDimensions } from "@opentui/solid"
import { providerCards } from "../constants/providers"
import { modelCards } from "../constants/models"
import { layout } from "../constants/tui"
import type { ContentViewport } from "../types/navigation"
import { createCardGrid } from "./card-grid"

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
  const providers = createCardGrid(providerCards, viewport)
  const models = createCardGrid(modelCards, viewport)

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
    providerRows: providers.rows,
    providerCardWidth: providers.cardWidth,
    roomyProviderCards: providers.roomy,
    modelRows: models.rows,
    modelCardWidth: models.cardWidth,
    roomyModelCards: models.roomy,
    showModelSummary: () => height() >= layout.infoPaddingHeight,
    modelDepthLabel: (label: string) =>
      height() >= layout.infoPaddingHeight ? label : "Depth",
    modelRuntimeLabel: () =>
      height() >= layout.infoPaddingHeight ? "Audio runtime" : "Setup",
    roomyProviderSetup,
    framedProviderDialog,
    modelRemovalBodyHeight: () =>
      Math.max(
        1,
        Math.min(
          6,
          size().height -
            (roomyProviderSetup() ? 10 : framedProviderDialog() ? 6 : 4),
        ),
      ),
    providerSetupFieldRows,
    providerScrollAlignment: () =>
      providers.roomy() ? ("nearest" as const) : ("start" as const),
    providerTestLabel: () =>
      providers.cardWidth() >= layout.providerActionLabelWidth
        ? "Test connection"
        : "Test",
    providerConnectLabel: () =>
      providers.cardWidth() >= layout.providerActionLabelWidth
        ? "Connect catalog"
        : "Connect",
  }
}
