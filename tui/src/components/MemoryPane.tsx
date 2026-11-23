import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import { singleLine } from "../format"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"

export function MemoryPane({ state }: StateProps) {
  return (
    <scrollbox ref={state.memory.setScroll} flexGrow={1} minHeight={0}>
      <Line color={colors.muted}>{state.t("Saved searches")}</Line>
      <Show
        when={state.info.historyRows().length}
        fallback={
          <text fg={colors.text}>
            {state.t("Run a search in Discovery to start your history.")}
          </text>
        }
      >
        <For each={state.info.historyRows()}>
          {(entry) => (
            <box id={entry.id}>
              <box flexDirection="row" height={1}>
                <Line
                  grow
                  color={
                    state.memory.selected()?.id === entry.id
                      ? colors.accent
                      : colors.text
                  }
                >
                  {entry.query}
                </Line>
                <Line color={colors.muted}>{entry.count}</Line>
              </box>
              <box flexDirection="row" flexWrap="wrap">
                <Button
                  label={state.t("Replay")}
                  action={() => state.actions.replay(entry.request)}
                />
                <Button
                  label={state.t("Options")}
                  action={() => state.actions.openOptions(entry.request)}
                />
              </box>
            </box>
          )}
        </For>
      </Show>
      <Line color={colors.accent}>{state.t("Liked tracks")}</Line>
      <For each={state.search.likes()}>
        {(entry) => (
          <box id={`rating:${entry.searchId}:${entry.trackId}`}>
            <Line
              color={
                state.memory.selected()?.favorite?.trackId === entry.trackId
                  ? colors.accent
                  : colors.text
              }
            >
              {singleLine(entry.track.title)} — {singleLine(entry.track.artist)}
            </Line>
            <box flexDirection="row" flexWrap="wrap">
              <Button
                label={state.t("Play / link")}
                action={() => state.actions.play(entry.track)}
              />
              <Button
                label={state.t("Remove")}
                action={() =>
                  void state.search.rate(
                    entry.searchId,
                    entry.trackId,
                    "remove",
                  )
                }
              />
              <Show when={state.memory.canReplay(entry.request)}>
                <Button
                  label={state.t("Replay")}
                  action={() => state.actions.replay(entry.request)}
                />
                <Button
                  label={state.t("Options")}
                  action={() => state.actions.openOptions(entry.request)}
                />
              </Show>
            </box>
          </box>
        )}
      </For>
      <Show when={state.actions.queue().length}>
        <Line color={colors.accent}>{state.t("Smart queue")}</Line>
        <Button
          label={state.t("Play queue")}
          action={state.actions.playQueue}
        />
        <For each={state.actions.queue()}>
          {(entry) => (
            <box flexDirection="row">
              <Button
                label={state.t("Play")}
                action={() => state.actions.play(entry.track)}
              />
              <Line grow>
                {singleLine(entry.track.title)} · {entry.source} ·{" "}
                {entry.reason}
              </Line>
            </box>
          )}
        </For>
      </Show>
      <For each={state.actions.details()}>
        {(value) => (
          <text fg={colors.text} wrapMode="char">
            {value}
          </text>
        )}
      </For>
      <Show when={state.actions.message() || state.search.memoryNotice()}>
        {(value) => <text fg={colors.muted}>{value()}</text>}
      </Show>
    </scrollbox>
  )
}
