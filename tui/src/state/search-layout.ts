import { layout } from "../constants/tui"
import type { ContentViewport } from "../types/navigation"

export function createSearchLayout(viewport: ContentViewport) {
  const width = viewport.contentWidth
  const height = viewport.contentHeight
  const framed = () =>
    width() >= layout.searchCardWidth && height() >= layout.searchCardHeight
  const roomy = () =>
    width() >= layout.providerMinCardWidth &&
    height() >= layout.searchRoomyHeight
  const sidebar = () =>
    width() >= layout.trackDetailsWidth && height() >= layout.trackDetailsHeight

  // Match the right edge of the card grids and reserve the details scrollbar.
  const cardWidth = () => width() - (framed() || sidebar() ? 3 : 2)
  const sidebarWidth = () =>
    Math.min(
      layout.trackSidebarMaxWidth,
      Math.max(layout.trackSidebarMinWidth, Math.floor(cardWidth() / 3)),
    )
  const listWidth = () =>
    cardWidth() - (sidebar() ? sidebarWidth() + layout.providerGridGap : 0)
  const inset = () => (framed() ? (roomy() ? 6 : 4) : 0)
  const innerWidth = () => cardWidth() - inset()
  const tableWidth = () => listWidth() - inset()
  const compact = () => innerWidth() < layout.searchCompactWidth
  const fullHeader = () => innerWidth() >= layout.searchHeaderWidth

  return {
    framed,
    roomy,
    sidebar,
    cardWidth,
    detailsWidth: sidebarWidth,
    sidebarWidth: () => sidebarWidth() + 1,
    listWidth,
    innerWidth,
    compact,
    fullHeader,
    gap: () => (framed() ? 1 : 0),
    bodyGap: () =>
      framed() && height() >= layout.providerRoomyHeight
        ? layout.providerDescriptionGap
        : 0,
    showArtist: () => tableWidth() >= layout.trackArtistWidth,
    showTime: () => tableWidth() >= layout.trackDurationWidth,
    showColumns: () => framed() && height() >= layout.providerRoomyHeight,
    controlPadding: () => (compact() ? 0 : 1),
    actionPadding: () =>
      !framed() && innerWidth() < layout.libraryActionsWidth ? 0 : 1,
    addLabel: () =>
      innerWidth() >= layout.libraryActionsWidth ? "Add track" : "Add",
    importLabel: () => (fullHeader() ? "Import folder" : "Import"),
  }
}
