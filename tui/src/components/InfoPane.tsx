import { For, Match, Show, Switch } from "solid-js"
import { version } from "../../package.json"
import { colors } from "../constants/tui"
import type { InfoPaneProps } from "../types/tui"
import { Button, Line } from "./controls"
import { ModelPane } from "./ModelPane"
import { ProvidersPane } from "./ProvidersPane"

export function InfoPane({ state, tab }: InfoPaneProps) {
  const { info, layout } = state

  return <box flexGrow={1} minHeight={0} paddingX={1} paddingTop={layout.infoPadding()}>
    <box height={1} flexShrink={0} flexDirection="row">
      <Line color={colors.accent} grow><strong>{tab}</strong></Line>
      <Show when={tab === "Settings" && !state.reloading()}>
        <Button label={layout.reloadLabel()} action={state.reloadCatalog} />
      </Show>
    </box>

    <scrollbox focusable focused flexGrow={1} minHeight={0}>
      <Switch>
        <Match when={tab === "Memory"}>
          <text fg={colors.muted}>Searches this session</text>
          <Show when={info.historyRows().length} fallback={<text fg={colors.text}>Run a search in Discovery to start your history.</text>}>
            <For each={info.historyRows()}>{(entry) => <box flexDirection="row" height={1}>
              <Line grow>{entry.query}</Line>
              <Line color={colors.muted}>{"  "}{entry.count}</Line>
            </box>}</For>
          </Show>
        </Match>

        <Match when={tab === "Model"}>
          <ModelPane state={state} />
        </Match>

        <Match when={tab === "Providers"}>
          <ProvidersPane state={state} />
        </Match>

        <Match when={tab === "Settings"}>
          <text fg={colors.text}>Catalog · {info.catalogStatus()}</text>
          <Show when={info.catalogError()}>
            {(error) => <text fg={colors.muted}>{error()}</text>}
          </Show>
          <Show when={state.catalogActionError() ?? info.settingsError()}>
            {(error) => <text fg={colors.muted}>{error()}</text>}
          </Show>
          <Show when={!state.reloading()}>
            <box flexDirection="row" height={1}>
              <Button label="c Connect catalog" action={state.openConnectCatalog} />
            </box>
          </Show>
          <Show when={state.canAddTrack()}>
            <box flexDirection="row" height={1}>
              <Button label="a Add track" action={state.openAddTrack} />
            </box>
          </Show>
          <Show when={state.showDefaultCatalogAction()}>
            <box flexDirection="row" height={1}>
              <Button label="d Use default" action={state.resetCatalog} />
            </box>
          </Show>
          <text fg={colors.text} wrapMode="char">{info.catalogPath()}</text>
          <text fg={colors.muted}>Source · {info.catalogSource()}</text>
          <text fg={colors.muted}>TUI · {version}</text>
        </Match>
      </Switch>
    </scrollbox>
  </box>
}
