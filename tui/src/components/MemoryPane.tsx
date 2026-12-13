import { For, Show } from "solid-js"
import { colors, layout } from "../constants/tui"
import { singleLine } from "../format"
import type { StateProps } from "../types/tui"
import { CardFrame } from "./CardFrame"
import { Button, Line } from "./controls"
import { MemoryCard } from "./MemoryCard"

export function MemoryPane({ state }: StateProps) {
  const { actions, memory, t } = state
  const grid = state.layout.memory

  return (
    <scrollbox
      ref={memory.setScroll}
      onSizeChange={memory.revealSelection}
      focusable
      focused={!state.navigation.menuOpen() && !state.modalOpen()}
      flexGrow={1}
      minHeight={0}
    >
      <box width="100%" gap={1}>
        <For each={grid.rows()}>
          {(row) => (
            <box
              flexDirection="row"
              alignItems="flex-start"
              gap={layout.providerGridGap}
              flexShrink={0}
            >
              <For each={row}>
                {(definition) => (
                  <MemoryCard state={state} definition={definition} />
                )}
              </For>
            </box>
          )}
        </For>
        <Show when={actions.queue().length}>
          <CardFrame
            id="memory-queue"
            title={memory.queueTitle()}
            statusLabel={String(actions.queue().length)}
            statusColor={colors.accent}
            roomy={grid.roomy()}
          >
            <box flexDirection="row" marginY={grid.bodyGap()}>
              <Button
                label={memory.queueAction()}
                action={actions.playQueue}
                active
                hoverable
              />
            </box>
            <For each={actions.queue()}>
              {(entry) => (
                <box flexDirection={grid.direction()} columnGap={1}>
                  <box flexDirection="row">
                    <Button
                      label={t("Play")}
                      action={() => actions.play(entry.track)}
                      hoverable
                    />
                  </box>
                  <Line grow={!grid.compact()}>
                    {singleLine(entry.track.title)} · {entry.source} ·{" "}
                    {entry.reason}
                  </Line>
                </box>
              )}
            </For>
          </CardFrame>
        </Show>
        <Show when={actions.details().length}>
          <CardFrame
            id="memory-details"
            title={memory.detailsTitle()}
            roomy={grid.roomy()}
          >
            <box marginTop={grid.bodyGap()}>
              <For each={actions.details()}>
                {(value) => (
                  <text fg={colors.text} wrapMode="char">
                    {value}
                  </text>
                )}
              </For>
            </box>
          </CardFrame>
        </Show>
        <Show when={actions.message() || state.search.memoryNotice()}>
          {(value) => <text fg={colors.muted}>{value()}</text>}
        </Show>
      </box>
    </scrollbox>
  )
}
