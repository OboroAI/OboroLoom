import { Button } from "./controls"
import { Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"

export function AppFooter({ state }: StateProps) {
  return (
    <box
      height={state.navigation.chromeHeight()}
      flexShrink={0}
      border={state.navigation.chromeHeight() === 2 ? ["top"] : []}
      borderColor={colors.border}
    >
      <box flexDirection="row" height={1}>
        <box id="model-downloads-button">
          <Button
            appearance="shell"
            label={state.models.downloads.icon()}
            width={state.models.downloads.buttonWidth}
            color={state.models.downloads.color()}
            action={state.openDownloads}
            active={state.downloadsOpen()}
            disabled={state.setupEditor.isOpen()}
          />
        </box>
        <box id="mode-picker-button" minWidth={0}>
          <Button
            appearance="shell"
            label={state.footer.modeLabel()}
            width={state.footer.modeWidth()}
            active={state.modesOpen()}
            action={state.openModes}
            disabled={state.modalOpen() || state.setupEditor.isOpen()}
          />
        </box>
        <box flexGrow={1} flexBasis={0} minWidth={0} />
        <Show when={state.footer.showSettings()}>
          <Button
            appearance="shell"
            label={state.footer.settingsLabel()}
            active={state.tab() === "Settings"}
            action={() => state.navigation.selectTab("Settings")}
            disabled={state.navigation.blocked()}
          />
        </Show>
        <Button
          appearance="shell"
          label={state.footer.helpLabel()}
          action={state.footerAction}
          disabled={state.modalOpen()}
        />
        <Button
          appearance="shell"
          label={state.footer.quitLabel()}
          action={state.quit}
          disabled={state.modalOpen()}
        />
      </box>
    </box>
  )
}
