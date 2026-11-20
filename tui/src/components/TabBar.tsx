import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import { numberedTabLabel } from "../state/layout"
import type { StateProps } from "../types/tui"
import { Button } from "./controls"

export function TabBar({ state }: StateProps) {
  return <box flexShrink={0} backgroundColor={colors.panel} flexDirection="column" border={["bottom"]} borderColor={colors.border}>
    <Show when={state.layout.compactTabs()} fallback={
      <For each={state.layout.tabGroups()}>{(group) =>
        <box flexDirection="row" height={1}>
          <For each={group}>{(tab) =>
            <Button label={state.layout.tabLabel(tab)} action={() => state.navigate(tab)} active={state.tab() === tab} />
          }</For>
        </box>
      }</For>
    }>
      <box flexDirection="row" height={1}>
        <Button label="‹" action={() => state.cycle(-1)} />
        <Button label={numberedTabLabel(state.tab())} active action={() => state.navigate(state.tab())} />
        <Button label="›" action={() => state.cycle(1)} />
      </box>
    </Show>
  </box>
}
