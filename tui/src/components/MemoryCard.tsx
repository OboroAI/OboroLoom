import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { MemoryCardProps } from "../types/memory"
import { CardFrame } from "./CardFrame"
import { Button, Line } from "./controls"

export function MemoryCard({ state, definition }: MemoryCardProps) {
  const { memory, t } = state
  const grid = state.layout.memory

  return (
    <CardFrame
      {...memory.card(definition)}
      width={grid.cardWidth()}
      roomy={grid.roomy()}
    >
      <box gap={1} marginTop={grid.bodyGap()}>
        <For
          each={memory.sections[definition.id]()}
          fallback={
            <text fg={colors.muted} wrapMode="word">
              {t(definition.empty)}
            </text>
          }
        >
          {(entry) => (
            <box
              id={entry.id}
              flexShrink={0}
              onMouseDown={onLeftClick(() => memory.select(entry))}
            >
              <box flexDirection={grid.direction()} columnGap={1}>
                <Line
                  grow={!grid.compact()}
                  color={memory.isSelected(entry) ? colors.accent : colors.text}
                >
                  {entry.title}
                </Line>
                <Show when={entry.count}>
                  <Line color={colors.muted}>{entry.count}</Line>
                </Show>
              </box>
              <box flexDirection="row" flexWrap="wrap" columnGap={1}>
                <For each={entry.actions}>
                  {(action, index) => (
                    <Button
                      {...action}
                      active={memory.isSelected(entry) && index() === 0}
                      hoverable
                    />
                  )}
                </For>
              </box>
            </box>
          )}
        </For>
      </box>
    </CardFrame>
  )
}
