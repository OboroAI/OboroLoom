import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { StateProps } from "../types/tui"
import { Action, Button, Line } from "./controls"
import { TrackDetails } from "./TrackDetails"
import { TrackRow } from "./TrackRow"

export function SearchPane({ state }: StateProps) {
  return <box flexDirection="row" flexGrow={1} minHeight={0}>
    <box flexGrow={1} flexBasis={0} minWidth={0} flexDirection="column" overflow="hidden">
      <box flexDirection="row" height={1} flexShrink={0} marginTop={state.layout.searchMargin()}
        backgroundColor={colors.panel} paddingLeft={1}>
        <Line color={state.editing() ? colors.accent : colors.muted} width={2}>/</Line>
        <input id="search" flexGrow={1} flexBasis={0} minWidth={1} focused={state.editing()}
          value={state.query()} placeholder={state.searchPlaceholder()}
          textColor={colors.text} focusedTextColor={colors.text} placeholderColor={colors.muted}
          backgroundColor={colors.panel} focusedBackgroundColor={colors.panel} cursorColor={colors.accent}
          onMouseDown={onLeftClick(state.focusSearch)}
          onInput={state.setQuery} onSubmit={state.submit} />
        <Button label={state.layout.searchLabel()} action={state.submitCurrentQuery} />
      </box>

      <box height={1} flexShrink={0} paddingX={1} overflow="hidden">
        <Line color={colors.muted}>{state.tableLabel()}</Line>
      </box>

      <Show when={state.showSearchSettings()}>
        <box height={1} flexShrink={0} flexDirection="row" paddingX={1}>
          <Button label="6 Settings" action={state.openSettings} />
        </box>
      </Show>
      <Show when={state.showProviderSetup()}>
        <box paddingX={1}>
          <Action label="5 Providers" action={state.openProviders} />
        </box>
      </Show>
      <Show when={state.searchTab() === "Library" && state.canAddTrack()}>
        <box height={1} flexShrink={0} flexDirection="row" paddingX={1}>
          <Button label="a Add track" action={state.openAddTrack} />
        </box>
      </Show>

      <box id="tracks" ref={state.list.setElement} flexGrow={1} minHeight={0} overflow="hidden"
        onSizeChange={state.list.measure} onMouseScroll={state.list.scroll}>
        <For each={state.list.visibleRows()}>{(track, index) =>
          <TrackRow track={track} active={state.list.isSelected(index())} showDuration={state.layout.showDuration()}
            select={() => state.selectTrack(index())} />
        }</For>
      </box>
    </box>

    <Show when={state.layout.showDetails()}>
      <scrollbox width={29} flexShrink={0} minHeight={0} border={["left"]} borderColor={colors.border}
        paddingX={1} paddingTop={1}>
        <Line color={colors.muted}>TRACK DETAILS</Line>
        <Show when={state.list.details()} fallback={<text fg={colors.muted}>Select a track to see its metadata.</text>}>
          {(track) => <TrackDetails track={track()} />}
        </Show>
      </scrollbox>
    </Show>
  </box>
}
