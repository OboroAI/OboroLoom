import { For, Show } from "solid-js"
import {
  navigationGroups,
  navigationLayout,
  navigationSymbols,
} from "../constants/navigation"
import { colors } from "../constants/tui"
import type { NavigationPanelProps } from "../types/navigation"
import { Button, Line } from "./controls"

export function NavigationPanel(props: NavigationPanelProps) {
  const { state } = props

  return (
    <box
      width={
        props.floating
          ? state.navigation.menuWidth()
          : navigationLayout.panelWidth
      }
      height={props.floating ? state.navigation.menuHeight() : "100%"}
      flexShrink={0}
      border={props.floating ? true : ["right"]}
      borderColor={colors.border}
      backgroundColor={colors.background}
      paddingTop={props.floating ? 0 : navigationLayout.sectionGap}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <scrollbox
        ref={state.navigation.setScroll}
        onSizeChange={state.navigation.revealSelection}
        flexGrow={1}
        minHeight={0}
        contentOptions={{ gap: navigationLayout.sectionGap }}
      >
        <For each={navigationGroups}>
          {(group) => (
            <box flexShrink={0}>
              <box paddingX={navigationLayout.contentPadding} height={1}>
                <Line color={colors.muted}>{state.t(group.label)}</Line>
              </box>
              <For each={group.tabs}>
                {(tab) => (
                  <Show when={props.floating || tab !== "Settings"}>
                    <box id={`navigation-${tab}`} height={1} flexShrink={0}>
                      <Button
                        appearance="shell"
                        label={`${state.tab() === tab ? navigationSymbols.selected : " "} ${state.t(tab)}`}
                        active={
                          props.floating
                            ? state.navigation.highlighted() === tab
                            : state.tab() === tab
                        }
                        disabled={state.navigation.blocked()}
                        action={() => state.navigation.selectTab(tab)}
                      />
                    </box>
                  </Show>
                )}
              </For>
            </box>
          )}
        </For>
      </scrollbox>
    </box>
  )
}
