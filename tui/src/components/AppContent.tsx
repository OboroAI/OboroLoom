import { For, Match, Switch } from "solid-js"
import { colors, shortcuts } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { InfoPane } from "./InfoPane"
import { ProvidersPane } from "./ProvidersPane"
import { ModelsPane } from "./ModelsPane"
import { SearchPane } from "./SearchPane"
import { SetupEditor } from "./SetupEditor"
import { TrackDetails } from "./TrackDetails"
import { Line } from "./controls"

export function AppContent({ state }: StateProps) {
  return (
    <Switch>
      <Match when={state.setupEditor.isOpen() && state.tab() !== "Providers"}>
        <SetupEditor t={state.t} editor={state.setupEditor} />
      </Match>
      <Match when={state.overlay() === "help"}>
        <scrollbox flexGrow={1} minHeight={0} paddingX={1}>
          <Line color={colors.accent}>
            <strong>{state.t("Keyboard shortcuts")}</strong>
          </Line>
          <For each={shortcuts}>
            {([key, behavior]) => (
              <text fg={colors.text}>
                <strong>{key}</strong>
                {"  "}
                {state.t(behavior)}
              </text>
            )}
          </For>
        </scrollbox>
      </Match>
      <Match when={state.overlay() === "track" && state.list.details()} keyed>
        {(track) => (
          <scrollbox flexGrow={1} minHeight={0} paddingX={1}>
            <TrackDetails track={track} />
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
