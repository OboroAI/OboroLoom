import { createMemo } from "solid-js"
import { layout } from "../constants/tui"
import type { ContentViewport } from "../types/navigation"

export function createCardGrid<T>(
  cards: readonly T[],
  viewport: ContentViewport,
) {
  // Pane padding uses two cells; the scrollbox reserves one for its scrollbar.
  const width = () => viewport.contentWidth() - 3
  const columns = createMemo(() =>
    Math.min(
      cards.length,
      Math.max(
        1,
        Math.floor(
          (width() + layout.providerGridGap) /
            (layout.providerMinCardWidth + layout.providerGridGap),
        ),
      ),
    ),
  )
  const rows = createMemo(() =>
    Array.from({ length: Math.ceil(cards.length / columns()) }, (_, index) =>
      cards.slice(index * columns(), (index + 1) * columns()),
    ),
  )
  const cardWidth = () =>
    Math.floor((width() - (columns() - 1) * layout.providerGridGap) / columns())

  return {
    rows,
    cardWidth,
    roomy: () =>
      cardWidth() >= layout.providerMinCardWidth &&
      viewport.contentHeight() >= layout.providerRoomyHeight,
  }
}
