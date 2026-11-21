import { For, Show } from "solid-js"
import { colors, layout } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"

export function TabBar({ state }: StateProps) {
  const { navigation } = state

  return <box flexShrink={0} height={2} flexDirection="row" alignItems="flex-start"
    paddingX={1} backgroundColor={colors.panel} border={["bottom"]} borderColor={colors.border}>
    <Show when={navigation.wordmark()}>
      <box width={layout.wordmarkWidth} flexShrink={0} height={1}>
        <Line color={colors.text}><span style={{ fg: colors.accent }}>◒ </span><strong>oboro music</strong></Line>
      </box>
    </Show>
    <Show when={navigation.compact()} fallback={
      <For each={navigation.items()}>{item =>
        <Button shortcut={item.key} label={item.label} active={state.tab() === item.tab}
          action={() => state.navigate(item.tab)} />
      }</For>
    }>
      <Button label="‹" action={() => state.cycle(-1)} />
      <Button label={state.t(state.tab())} active action={() => state.navigate(state.tab())} />
      <Button label="›" action={() => state.cycle(1)} />
    </Show>
  </box>
}
