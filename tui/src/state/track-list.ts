import { createEffect, createMemo, createSignal } from "solid-js"
import { scrollStep } from "../constants/tui"
import { trackDisplay } from "../format"
import type { BoxRenderable, MouseEvent } from "@opentui/core"
import type { Accessor } from "solid-js"
import type { Track } from "../types/core"

export function createTrackList(rows: Accessor<Track[]>) {
  const [selected, setSelected] = createSignal(0)
  const [top, setTop] = createSignal(0)
  const [pageSize, setPageSize] = createSignal(1)

  const visibleRows = createMemo(() => rows().slice(top(), top() + pageSize()))
  const chosen = createMemo<Track | undefined>(() => rows()[selected()])
  const details = createMemo(() => {
    const track = chosen()
    return track && trackDisplay(track)
  })

  let list: BoxRenderable | undefined

  createEffect(() => {
    const cursor = selected()
    const capacity = pageSize()
    const maxTop = Math.max(0, rows().length - capacity)

    setTop((current) => {
      const cursorVisibleTop = Math.max(
        cursor - capacity + 1,
        Math.min(current, cursor),
      )
      return Math.min(maxTop, cursorVisibleTop)
    })
  })

  function reset() {
    setSelected(0)
    setTop(0)
  }

  function move(amount: number) {
    setSelected((index) =>
      Math.max(0, Math.min(rows().length - 1, index + amount)),
    )
  }

  function scroll(event: MouseEvent) {
    if (event.scroll?.direction === "up") move(-scrollStep)
    if (event.scroll?.direction === "down") move(scrollStep)
  }

  const cursorAt = (index: number) => top() + index

  return {
    visibleRows,
    chosen,
    details,
    pageSize,
    reset,
    move,
    scroll,

    select: (index: number) => setSelected(cursorAt(index)),
    isSelected: (index: number) => cursorAt(index) === selected(),

    setElement: (node: BoxRenderable) => {
      list = node
    },
    measure: () => setPageSize(Math.max(1, list?.height ?? 1)),
  }
}
