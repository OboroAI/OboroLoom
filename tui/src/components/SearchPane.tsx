import { Show } from "solid-js"
import { layout } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { RecentSearches } from "./RecentSearches"
import { SearchPanel } from "./SearchPanel"
import { SearchResults } from "./SearchResults"
import { TrackDetails } from "./TrackDetails"

export function SearchPane({ state }: StateProps) {
  const size = state.layout.search
  return (
    <box
      flexGrow={1}
      minHeight={0}
      paddingX={1}
      paddingTop={size.gap()}
      gap={size.gap()}
    >
      <SearchPanel state={state} />
      <Show when={state.discoveryStart.recent().length}>
        <RecentSearches state={state} />
      </Show>
      <Show when={state.list.count()}>
        <box
          flexDirection="row"
          alignItems="flex-start"
          flexGrow={1}
          flexBasis={0}
          minHeight={0}
          gap={layout.providerGridGap}
        >
          <SearchResults state={state} />
          <Show when={state.sidebarTrack()}>
            {(track) => (
              <scrollbox
                width={size.sidebarWidth()}
                height="100%"
                flexShrink={0}
              >
                <TrackDetails
                  track={track()}
                  state={state}
                  width={size.detailsWidth()}
                />
              </scrollbox>
            )}
          </Show>
        </box>
      </Show>
    </box>
  )
}
