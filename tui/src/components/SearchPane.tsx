import { For, Show } from "solid-js"
import { colors, layout } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Action, Line } from "./controls"
import { SearchBar } from "./SearchBar"
import { SearchResultActions } from "./SearchResultActions"
import { TrackDetails } from "./TrackDetails"
import { TrackRow } from "./TrackRow"

export function SearchPane({ state }: StateProps) {
  return (
    <box
      flexGrow={1}
      minHeight={0}
      paddingX={1}
      paddingTop={state.layout.searchMargin()}
    >
      <SearchBar state={state} />

      <box
        flexDirection="row"
        flexGrow={1}
        minHeight={0}
        columnGap={1}
        marginTop={state.layout.searchResultsMargin()}
      >
        <box flexGrow={1} flexBasis={0} minWidth={0} overflow="hidden">
          <Line color={colors.muted}>{state.tableLabel()}</Line>
          <SearchResultActions state={state} />
          <Show when={state.showConnectCatalog()}>
            <Action
              label={state.t("Connect catalog")}
              action={state.openConnectCatalog}
            />
          </Show>
          <Show when={state.actions.message()}>
            {(value) => <Line color={colors.muted}>{value()}</Line>}
          </Show>

          <box
            id="tracks"
            ref={state.list.setElement}
            flexGrow={1}
            minHeight={0}
            overflow="hidden"
            onSizeChange={state.list.measure}
            onMouseScroll={state.list.scroll}
          >
            <For each={state.list.visibleRows()}>
              {(track, index) => (
                <TrackRow
                  track={track}
                  active={state.list.isSelected(index())}
                  showArtist={state.layout.showArtist()}
                  showDuration={state.layout.showDuration()}
                  select={() => state.selectTrack(index())}
                />
              )}
            </For>
          </box>
        </box>

        <Show when={state.sidebarTrack()}>
          {(track) => (
            <scrollbox
              width={layout.trackSidebarWidth}
              flexShrink={0}
              minHeight={0}
              border={["left"]}
              borderColor={colors.border}
              paddingX={1}
            >
              <Line color={colors.muted}>{state.t("Track details")}</Line>
              <TrackDetails track={track()} />
            </scrollbox>
          )}
        </Show>
      </box>
    </box>
  )
}
