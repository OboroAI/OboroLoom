import { For, Match, Show, Switch } from "solid-js"
import { version } from "../../package.json"
import { colors } from "../constants/tui"
import type { InfoPaneProps } from "../types/tui"
import { Button, Line } from "./controls"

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
          <text fg={colors.text}>Mode · {info.modelLabel()}</text>
          <Show when={info.lastRun()} fallback={<text fg={colors.muted}>Run a Discovery search to see ranking statistics.</text>}>
            {(run) => <>
              <Line color={colors.muted}>Last search · {run().query}</Line>
              <text fg={colors.text}>{run().candidates}</text>
              <text fg={colors.text}>Audio analyzed · {run().analyzed}</text>
              <Show when={run().failed}>
                <text fg={colors.muted}>Audio analysis failures · {run().failed}</text>
              </Show>
            </>}
          </Show>
        </Match>

        <Match when={tab === "Providers"}>
          <text fg={colors.text}>Local tracks · {info.catalogStatus()}</text>
          <Show when={info.catalogError()}>
            {(error) => <text fg={colors.muted}>{error()}</text>}
          </Show>

          <Show when={info.providersUsed()}>
            {(names) => <text fg={colors.muted}>Used in last search · {names()}</text>}
          </Show>
        </Match>

        <Match when={tab === "Settings"}>
          <text fg={colors.text}>Catalog · {info.catalogStatus()}</text>
          <Show when={info.catalogError()}>
            {(error) => <text fg={colors.muted}>{error()}</text>}
          </Show>
          <text fg={colors.text} wrapMode="char">{info.catalogPath()}</text>
          <text fg={colors.muted}>Source · {info.catalogSource()}</text>
          <text fg={colors.muted}>TUI · {version}</text>
        </Match>
      </Switch>
    </scrollbox>
  </box>
}
