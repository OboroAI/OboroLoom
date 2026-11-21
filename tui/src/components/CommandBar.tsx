import { For } from "solid-js"
import { createCommandBar } from "../state/command-bar"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button } from "./controls"

export function CommandBar({ state }: StateProps) {
  const bar = createCommandBar(state)

  return <box flexDirection="row" height={1} flexShrink={0} backgroundColor={colors.panel}>
    <For each={bar().left}>{item =>
      <Button shortcut={item.shortcut} label={item.label} action={item.action} />
    }</For>
    <box flexGrow={1} />
    <For each={bar().right}>{item =>
      <Button shortcut={item.shortcut} label={item.label} action={item.action} />
    }</For>
  </box>
}
