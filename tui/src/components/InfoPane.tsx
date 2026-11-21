import { Match, Switch } from "solid-js"
import { setupLayout } from "../constants/setup"
import type { InfoPaneProps } from "../types/tui"
import { MemoryPane } from "./MemoryPane"
import { ModelPane } from "./ModelPane"
import { SettingsPane } from "./SettingsPane"

export function InfoPane({ state, tab }: InfoPaneProps) {
  return <box flexGrow={1} minHeight={0} paddingX={1} paddingTop={state.layout.infoPadding()}>
    <Switch>
      <Match when={tab === "Memory"}><MemoryPane state={state} /></Match>
      <Match when={tab !== "Memory"}>
        <scrollbox focusable focused flexGrow={1} minHeight={0}>
          <box width="100%" maxWidth={setupLayout.contentWidth} alignSelf="flex-start" gap={1}>
            <Switch>
              <Match when={tab === "Model"}><ModelPane state={state} /></Match>
              <Match when={tab === "Settings"}><SettingsPane state={state} /></Match>
            </Switch>
          </box>
        </scrollbox>
      </Match>
    </Switch>
  </box>
}
