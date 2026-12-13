import { useTerminalDimensions } from "@opentui/solid"
import { createMemo } from "solid-js"
import { providerCards } from "../constants/providers"
import { modelCards } from "../constants/models"
import { layout, memoryCards } from "../constants/tui"
import type { ContentViewport } from "../types/navigation"
import { createCardGrid } from "./card-grid"
import { createSearchLayout } from "./search-layout"

export function useTuiLayout(viewport: ContentViewport) {
  const size = useTerminalDimensions()
  const width = viewport.contentWidth
  const height = viewport.contentHeight
  const roomyProviderSetup = () =>
    size().width >= layout.providerRoomyWidth &&
    size().height >= layout.providerStackedFormHeight
  const paddedProviderDialog = () =>
    size().width >= layout.providerRoomyWidth &&
    size().height >= layout.providerDialogPaddingHeight
  const providers = createCardGrid(providerCards, viewport)
  const models = createCardGrid(modelCards, viewport)
  const memory = createCardGrid(memoryCards, viewport)
  const compactMemory = createMemo(
    () => memory.cardWidth() < layout.memoryLabelWidth,
  )

  function providerSetupFieldRows(
    count: number,
    hasHint: boolean,
    hasError: boolean,
  ) {
    const roomy = roomyProviderSetup()
    const preferred = roomy ? 6 * count - 1 : count
    const modalRows = size().height - 2
    // Compact actions may wrap to two rows when translated.
    const chromeRows = roomy ? 9 : paddedProviderDialog() ? 5 : 3
    const hintRows = hasHint ? layout.providerSetupHintRows + 1 : 0
    const errorRows = hasError ? (roomy ? 3 : 2) : 0
    const available = modalRows - chromeRows - hintRows - errorRows

    return Math.max(1, Math.min(preferred, available))
  }

  return {
    fits: () =>
      size().width >= layout.minWidth && size().height >= layout.minHeight,
    search: createSearchLayout(viewport),
    infoPadding: () => (height() >= layout.infoPaddingHeight ? 1 : 0),
    reloadLabel: () =>
      width() >= layout.reloadLabelWidth ? "Reload catalog" : "Reload",
    providerRows: providers.rows,
    providerCardWidth: providers.cardWidth,
    roomyProviderCards: providers.roomy,
    modelRows: models.rows,
    modelCardWidth: models.cardWidth,
    roomyModelCards: models.roomy,
    memory: {
      ...memory,
      compact: compactMemory,
      direction: () =>
        compactMemory() ? ("column" as const) : ("row" as const),
      bodyGap: () => (memory.roomy() ? layout.providerDescriptionGap : 0),
    },
    roomyProviderSetup,
    paddedProviderDialog,
    modelRemovalBodyHeight: () =>
      Math.max(
        1,
        Math.min(
          6,
          size().height -
            (roomyProviderSetup() ? 10 : paddedProviderDialog() ? 6 : 4),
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
