import { For, Show } from "solid-js"
import { createMusicPane } from "../state/music-pane"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"
import { DiscoveryHome } from "./DiscoveryHome"
import { SearchTools } from "./SearchTools"
import { SearchField } from "./SearchField"
import { TrackInspector } from "./TrackInspector"
import { TrackRow } from "./TrackRow"

export function SearchPane({ state }: StateProps) {
  const pane = createMusicPane(state)

  return <box flexGrow={1} minHeight={0} paddingX={1} paddingTop={state.layout.searchMargin()}>
    <SearchField state={state} />
    <box flexDirection="row" flexGrow={1} minHeight={0} marginTop={pane.innerMargin()}>
      <box flexGrow={1} flexBasis={0} minWidth={0}>
        <SearchTools state={state} pane={pane} />
        <Show when={pane.notice()}>{notice => <text fg={colors.warning}>{notice()}</text>}</Show>
        <Show when={state.actions.message()}>
          <box height={1} flexDirection="row" flexShrink={0}>
            <Line grow color={colors.text}>{state.t(state.actions.message())}</Line>
            <Show when={state.actions.task()}>
              <Button label={state.t("Stop")} action={state.actions.cancel} />
            </Show>
          </box>
        </Show>

        <Show when={pane.home()} fallback={
          <box id="tracks" ref={state.list.setElement} flexGrow={1} minHeight={0} overflow="hidden"
            onSizeChange={state.list.measure} onMouseScroll={state.list.scroll}>
            <For each={state.list.visibleRows()}>{(track, index) =>
              <TrackRow track={track} number={state.list.number(index())} active={state.list.isSelected(index())}
                group={pane.group()}
                showArtist={pane.showArtist()} showDuration={state.layout.showDuration()}
                select={() => state.selectTrack(index())} />
            }</For>
          </box>
        }>
          <DiscoveryHome state={state} pane={pane} />
        </Show>
      </box>
      <Show when={state.layout.showDetails() && state.list.details()}>
        <scrollbox width={30} flexShrink={0} minHeight={0} marginLeft={1} border={["left"]}
          borderColor={colors.border} paddingX={1}>
          <TrackInspector state={state} />
        </scrollbox>
      </Show>
    </box>
  </box>
}
