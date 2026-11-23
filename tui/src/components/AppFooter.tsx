import { Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { ShellButton } from "./ShellButton"

export function AppFooter({ state }: StateProps) {
  return <box height={state.navigation.chromeHeight()} flexShrink={0}
    border={state.navigation.chromeHeight() === 2 ? ["top"] : []} borderColor={colors.border}>
    <box flexDirection="row" height={1}>
      <Show when={state.footer.showSettings()}>
        <ShellButton label={state.footer.settingsLabel()} active={state.tab() === "Settings"}
          action={() => state.navigation.selectTab("Settings")} disabled={state.navigation.blocked()} />
      </Show>
      <box flexGrow={1} flexBasis={0} minWidth={0} />
      <Show when={!state.providerModalOpen()}>
        <ShellButton label={state.footer.helpLabel()} action={state.footerAction} />
        <ShellButton label={state.footer.quitLabel()} action={state.quit} />
      </Show>
    </box>
  </box>
}
