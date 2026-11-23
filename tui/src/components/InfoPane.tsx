import { SettingsPane } from "./SettingsPane"
import { Match, Show, Switch } from "solid-js"
import type { InfoPaneProps } from "../types/tui"
import { Button } from "./controls"
import { MemoryPane } from "./MemoryPane"
import { ModelPane } from "./ModelPane"

export function InfoPane({ state, tab }: InfoPaneProps) {
  const { layout } = state

  return (
    <box
      flexGrow={1}
      minHeight={0}
      paddingX={1}
      paddingTop={layout.infoPadding()}
    >
      <Show when={tab === "Settings" && !state.reloading()}>
        <box height={1} flexShrink={0} flexDirection="row">
          <Button
            label={state.t(layout.reloadLabel())}
            action={state.reloadCatalog}
          />
        </box>
      </Show>

      <Show
        when={tab === "Memory"}
        fallback={
          <scrollbox
            focusable
            focused={!state.navigation.menuOpen()}
            flexGrow={1}
            minHeight={0}
          >
            <Switch>
              <Match when={tab === "Model"}>
                <ModelPane state={state} />
              </Match>

              <Match when={tab === "Settings"}>
                <SettingsPane state={state} />
              </Match>
            </Switch>
          </scrollbox>
        }
      >
        <MemoryPane state={state} />
      </Show>
    </box>
  )
}
