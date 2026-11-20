import { MouseButton } from "@opentui/core"
import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import { singleLine } from "../core"
import { duration } from "../format"
import type { SearchPaneProps } from "../types/tui"
import { Button, Line } from "./controls"
import { TrackDetails } from "./TrackDetails"

export function SearchPane({ state }: SearchPaneProps) {
  return <box flexDirection="row" flexGrow={1} minHeight={0}>
    <box flexGrow={1} flexBasis={0} minWidth={0} flexDirection="column" overflow="hidden">
      <box flexDirection="row" height={1} flexShrink={0} marginTop={state.size().height >= 13 ? 1 : 0}
        backgroundColor={colors.panel} paddingLeft={1}>
        <Line color={state.editing() ? colors.accent : colors.muted} width={2}>/</Line>
        <input id="search" flexGrow={1} flexBasis={0} minWidth={1} focused={state.editing()}
          value={state.view().query} placeholder={state.tab() === "Library" ? "Filter library" : "Search tracks"}
          textColor={colors.text} focusedTextColor={colors.text} placeholderColor={colors.muted}
          backgroundColor={colors.panel} focusedBackgroundColor={colors.panel} cursorColor={colors.accent}
          onMouseDown={(event) => { if (event.button === MouseButton.LEFT) state.focusSearch() }}
          onInput={state.setQuery} onSubmit={state.submit} />
        <Button label={state.size().width >= 40 ? "Search ↵" : "↵"} action={() => state.submit(state.view().query)} />
      </box>
      <box height={1} flexShrink={0} paddingX={1} overflow="hidden">
        <Line color={colors.muted}>{state.tableLabel()}</Line>
      </box>
      <box id="tracks" ref={state.setTrackList} flexGrow={1} minHeight={0} overflow="hidden"
        onSizeChange={state.measureTrackList}
        onMouseScroll={(event) => {
          const direction = event.scroll?.direction
          if (direction === "up" || direction === "down") state.move(direction === "up" ? -3 : 3)
        }}>
        <For each={state.visibleRows()}>{(track, index) => {
          const cursor = () => state.top() + index()
          const active = () => cursor() === state.selected()
          return <box height={1} flexShrink={0} paddingX={1} flexDirection="row" overflow="hidden"
            backgroundColor={active() ? colors.panel : colors.background}
            onMouseDown={(event) => { if (event.button === MouseButton.LEFT) state.selectTrack(cursor()) }}>
            <Line width={2} color={colors.accent}>{active() ? "▎" : " "}</Line>
            <Line grow color={active() ? colors.accent : colors.text}>{singleLine(track.title)}</Line>
            <Line grow color={colors.muted}>{singleLine(track.artist)}</Line>
            <Show when={state.size().width >= 53}><Line width={6} color={colors.muted}>{duration(track.duration)}</Line></Show>
          </box>
        }}</For>
      </box>
    </box>
    <Show when={state.wide()}>
      <scrollbox width={29} flexShrink={0} minHeight={0} border={["left"]} borderColor={colors.border}
        paddingX={1} paddingTop={1}>
        <Line color={colors.muted}>TRACK DETAILS</Line>
        <Show when={state.chosen()} fallback={<text fg={colors.muted}>Select a track to see its metadata.</text>}>
          {(track) => <TrackDetails track={track()} />}
        </Show>
      </scrollbox>
    </Show>
  </box>
}
