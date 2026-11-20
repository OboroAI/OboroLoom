import { For, Match, Show, Switch } from "solid-js"
import { version } from "../../package.json"
import { catalogSourceLabels, colors } from "../constants/tui"
import { singleLine } from "../core"
import { countLabel } from "../format"
import type { InfoPaneProps } from "../types/tui"
import { Button, Line } from "./controls"

export function InfoPane({ state, tab }: InfoPaneProps) {
  return <box flexGrow={1} minHeight={0} paddingX={1} paddingTop={state.size().height >= 11 ? 1 : 0}>
    <box height={1} flexShrink={0} flexDirection="row">
      <Line color={colors.accent} grow><strong>{tab}</strong></Line>
      <Show when={tab === "Settings" && !state.reloading()}>
        <Button label={state.size().width >= 34 ? "r Reload catalog" : "r Reload"} action={state.reloadCatalog} />
      </Show>
    </box>
    <scrollbox focusable focused flexGrow={1} minHeight={0}>
      <Switch>
        <Match when={tab === "Memory"}>
          <text fg={colors.muted}>Searches this session</text>
          <Show when={state.history().length} fallback={<text fg={colors.text}>Run a search in Discovery to start your history.</text>}>
            <For each={state.history()}>{(entry) => <box flexDirection="row" height={1}>
              <Line grow>{singleLine(entry.query)}</Line>
              <Line color={colors.muted}>{"  "}{countLabel(entry.count, "match", "matches")}</Line>
            </box>}</For>
          </Show>
        </Match>
        <Match when={tab === "Model"}>
          <text fg={colors.text}>Mode · {singleLine(state.lastDiscovery()?.model ?? "Catalog metadata")}</text>
          <Show when={state.lastDiscovery()} fallback={<text fg={colors.muted}>Run a Discovery search to see ranking statistics.</text>}>
            {(run) => <>
              <Line color={colors.muted}>Last search · {singleLine(run().query)}</Line>
              <text fg={colors.text}>{countLabel(run().stats.candidateCount, "candidate")}</text>
              <text fg={colors.text}>Audio analyzed · {run().stats.analyzedCount}</text>
              <Show when={run().stats.failedCount}>
                <text fg={colors.muted}>Audio analysis failures · {run().stats.failedCount}</text>
              </Show>
            </>}
          </Show>
        </Match>
        <Match when={tab === "Providers"}>
          <text fg={colors.text}>Local tracks · {state.catalogStatus()}</text>
          <Show when={!state.reloading() && state.core().error}>
            <text fg={colors.muted}>{state.core().error}</text>
          </Show>
          <Show when={state.providersUsed()}>
            {(names) => <text fg={colors.muted}>Used in last search · {names()}</text>}
          </Show>
        </Match>
        <Match when={tab === "Settings"}>
          <text fg={colors.text}>Catalog · {state.catalogStatus()}</text>
          <Show when={!state.reloading() && state.core().error}>
            <text fg={colors.muted}>{state.core().error}</text>
          </Show>
          <text fg={colors.text} wrapMode="char">{singleLine(state.core().path)}</text>
          <text fg={colors.muted}>Source · {catalogSourceLabels[state.core().source]}</text>
          <text fg={colors.muted}>TUI · {version}</text>
        </Match>
      </Switch>
    </scrollbox>
  </box>
}
