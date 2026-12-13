import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { CardFrame } from "./CardFrame"
import { Line } from "./controls"
import { SearchResultActions } from "./SearchResultActions"
import { TrackRow } from "./TrackRow"

function TrackList({ state }: StateProps) {
  const { list } = state
  return (
    <box
      id="tracks"
      ref={list.setElement}
      flexBasis={state.layout.search.framed() ? list.count() : 0}
      flexGrow={1}
      flexShrink={1}
      minHeight={1}
      overflow="hidden"
      onSizeChange={list.measure}
      onMouseScroll={list.scroll}
    >
      <For each={list.visibleRows()}>
        {(track, index) => (
          <TrackRow
            track={track}
            active={list.isSelected(index())}
            showArtist={state.showArtist()}
            showTime={state.showTime()}
            showCount={state.showCount()}
            select={() => state.selectTrack(index())}
          />
        )}
      </For>
    </box>
  )
}

export function SearchResults({ state }: StateProps) {
  const { t } = state
  const size = state.layout.search
  return (
    <Show
      when={size.framed()}
      fallback={
        <box width={size.listWidth()} height="100%">
          <box height={1} flexShrink={1} overflow="hidden">
            <Line color={colors.muted}>{state.compactSummary()}</Line>
          </box>
          <TrackList state={state} />
        </box>
      }
    >
      <CardFrame
        id="search-results"
        title={state.resultTitle()}
        statusLabel={state.resultCount()}
        statusColor={colors.accent}
        selected={!state.editing()}
        width={size.listWidth()}
        maxHeight="100%"
        roomy={size.roomy()}
      >
        <Show when={!size.sidebar()}>
          <box
            flexDirection="row"
            flexShrink={0}
            marginTop={size.bodyGap()}
            gap={1}
          >
            <SearchResultActions state={state} />
          </box>
        </Show>
        <box marginTop={size.bodyGap()} flexShrink={1} minHeight={1}>
          <Show when={size.showColumns()}>
            <box
              flexDirection="row"
              paddingLeft={2}
              paddingRight={1}
              height={1}
              flexShrink={0}
              columnGap={1}
            >
              <Line color={colors.muted} grow>
                {state.titleColumn()}
              </Line>
              <Show when={state.showArtist()}>
                <Line color={colors.muted} grow>
                  {t("Artist")}
                </Line>
              </Show>
              <Show when={state.showTime() || state.showCount()}>
                <Line color={colors.muted} width={6}>
                  {t(state.showTime() ? "Time" : "Tracks").padStart(6)}
                </Line>
              </Show>
            </box>
          </Show>
          <TrackList state={state} />
        </box>
      </CardFrame>
    </Show>
  )
}
