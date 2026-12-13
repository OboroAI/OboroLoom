import { Match, Switch } from "solid-js"
import type { StateProps } from "../types/tui"
import { InfoPane } from "./InfoPane"
import { ProvidersPane } from "./ProvidersPane"
import { ModelsPane } from "./ModelsPane"
import { SearchPane } from "./SearchPane"
import { SetupEditor } from "./SetupEditor"
import { TrackDetails } from "./TrackDetails"

export function AppContent({ state }: StateProps) {
  return (
    <Switch>
      <Match when={state.setupEditor.isOpen() && !state.setupModalOpen()}>
        <SetupEditor t={state.t} editor={state.setupEditor} />
      </Match>
      <Match when={state.overlay() === "track" && state.details()} keyed>
        {(track) => (
          <scrollbox
            focusable
            focused={!state.navigation.menuOpen() && !state.modalOpen()}
            flexGrow={1}
            minHeight={0}
            paddingX={1}
            paddingTop={state.layout.infoPadding()}
          >
            <TrackDetails track={track} state={state} />
          </scrollbox>
        )}
      </Match>
      <Match when={state.searchTab()}>
        <SearchPane state={state} />
      </Match>
      <Match when={state.tab() === "Providers"}>
        <ProvidersPane state={state} />
      </Match>
      <Match when={state.tab() === "Models & Modes"}>
        <ModelsPane state={state} />
      </Match>
      <Match when={state.infoTab()} keyed>
        {(tab) => <InfoPane state={state} tab={tab} />}
      </Match>
    </Switch>
  )
}
