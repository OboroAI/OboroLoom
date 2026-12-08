import type { BoxRenderable, ScrollBoxRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createSignal } from "solid-js"
import { layout, shortcutGroups } from "../constants/tui"

const rowCount = shortcutGroups.reduce(
  (total, group) => total + group.items.length,
  0,
)

export function createHelpModal() {
  const size = useTerminalDimensions()
  const [scroll, setScroll] = createSignal<ScrollBoxRenderable>()
  const [contentHeight, setContentHeight] = createSignal(rowCount)

  const padded = () =>
    size().width >= layout.providerRoomyWidth &&
    size().height >= layout.providerDialogPaddingHeight
  const roomy = () =>
    padded() && size().height >= layout.providerStackedFormHeight

  function measureContent(this: BoxRenderable) {
    setContentHeight(this.height)
  }

  function bodyHeight() {
    // Chrome rows inside the modal area (terminal height minus header/footer):
    // borders 2, outer padding 2, and roomy adds inner padding 2, gaps 2,
    // title and Close row 2.
    const chrome = roomy() ? 12 : padded() ? 8 : 4
    return Math.max(1, Math.min(contentHeight(), size().height - chrome))
  }

  function reset() {
    const current = scroll()
    if (current && !current.isFreed()) current.scrollTo(0)
  }

  function scrollStep(name: string) {
    if (name === "up" || name === "k") return -1
    if (name === "down" || name === "j") return 1
    if (name === "pageup") return -bodyHeight()
    if (name === "pagedown") return bodyHeight()

    return 0
  }

  function key(name: string) {
    const step = scrollStep(name)
    if (!step) return

    scroll()?.scrollBy(step)
  }

  return { bodyHeight, key, measureContent, reset, setScroll }
}
