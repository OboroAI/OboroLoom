import { SettingsPane } from "./SettingsPane"
import { Show } from "solid-js"
import type { InfoPaneProps } from "../types/tui"
import { Button } from "./controls"
import { MemoryPane } from "./MemoryPane"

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
            focused={!state.modalOpen() && !state.navigation.menuOpen()}
            flexGrow={1}
            minHeight={0}
          >
            <SettingsPane state={state} />
          </scrollbox>
        }
      >
        <MemoryPane state={state} />
      </Show>
    </box>
  )
}
