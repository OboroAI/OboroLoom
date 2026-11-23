import { Show } from "solid-js"
import { appTitle } from "../constants/app"
import { navigationLayout } from "../constants/navigation"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"

export function AppHeader({ state }: StateProps) {
  return (
    <box
      height={state.navigation.chromeHeight()}
      flexShrink={0}
      border={state.navigation.chromeHeight() === 2 ? ["bottom"] : []}
      borderColor={colors.border}
    >
      <box height={1} flexDirection="row">
        <Show
          when={state.navigation.docked()}
          fallback={
            <Button
              appearance="shell"
              label={state.navigation.toggleSymbol()}
              action={state.navigation.toggle}
              disabled={state.navigation.blocked()}
            />
          }
        >
          <box
            width={navigationLayout.panelWidth}
            height={1}
            flexShrink={0}
            flexDirection="row"
            border={["right"]}
            borderColor={colors.border}
            paddingLeft={navigationLayout.contentPadding}
            gap={navigationLayout.contentPadding}
          >
            <Line grow color={colors.accent}>
              <strong>{appTitle}</strong>
            </Line>
            <Button
              appearance="shell"
              label={state.navigation.toggleSymbol()}
              action={state.navigation.toggle}
              disabled={state.navigation.blocked()}
            />
          </box>
        </Show>
        <box
          flexGrow={1}
          flexBasis={0}
          minWidth={0}
          paddingX={navigationLayout.contentPadding}
        >
          <Line grow>
            <strong>{state.t(state.tab())}</strong>
          </Line>
        </box>
      </box>
    </box>
  )
}
