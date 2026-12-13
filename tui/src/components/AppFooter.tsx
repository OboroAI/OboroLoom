import { Show } from "solid-js"
import { surfaceBorder } from "../constants/surface-border"
import { colors } from "../constants/tui"
import type { FooterSeparatorProps } from "../types/footer"
import type { StateProps } from "../types/tui"
import { Button } from "./controls"

function FooterSeparator(props: FooterSeparatorProps) {
  return (
    <text
      fg={colors.muted}
      bg={colors.background}
      selectable={false}
      height={1}
    >
      {props.tight ? " " : " · "}
    </text>
  )
}

export function AppFooter({ state }: StateProps) {
  const { footer, navigation } = state

  return (
    <box
      height={navigation.footerHeight()}
      flexShrink={0}
      border={navigation.chromeHeight() === 2 ? ["top"] : []}
      customBorderChars={surfaceBorder.topLeft}
      borderColor={colors.border}
      flexDirection={footer.stacked() ? "column" : "row"}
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
        <box id="mode-picker-button">
          <Button
            appearance="shell"
            label={footer.modeLabel()}
            paddingX={footer.controlPadding()}
            active={state.modesOpen()}
            action={state.openModes}
            disabled={state.modalOpen() || state.setupEditor.isOpen()}
          />
        </box>
        <FooterSeparator tight={footer.tight()} />
        <Button
          appearance="shell"
          label={footer.depthLabel()}
          paddingX={footer.controlPadding()}
          action={state.openDepth}
          active={state.depthOpen()}
          disabled={state.discoveryControlsDisabled()}
        />
        <FooterSeparator tight={footer.tight()} />
        <Button
          appearance="shell"
          label={footer.runtimeLabel()}
          paddingX={footer.controlPadding()}
          action={state.openRuntime}
          active={state.runtimeOpen()}
          disabled={state.discoveryControlsDisabled()}
        />
      </box>
      <box
        flexDirection="row"
        justifyContent="flex-end"
        flexGrow={1}
        height={1}
      >
        <Show when={footer.showSettings()}>
          <Button
            appearance="shell"
            label={footer.settingsLabel()}
            active={state.tab() === "Settings"}
            action={() => navigation.selectTab("Settings")}
            disabled={navigation.blocked()}
          />
          <FooterSeparator />
        </Show>
        <Button
          appearance="shell"
          label={footer.helpLabel()}
          action={state.footerAction}
          disabled={state.modalOpen()}
        />
        <FooterSeparator />
        <Button
          appearance="shell"
          label={footer.quitLabel()}
          action={state.quit}
          disabled={state.modalOpen()}
        />
      </box>
    </box>
  )
}
