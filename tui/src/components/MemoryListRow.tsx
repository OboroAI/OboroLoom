import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { MemoryListRowProps } from "../types/memory"
import { Button, Line } from "./controls"

export function MemoryListRow(props: MemoryListRowProps) {
  const { row, t } = props

  return <box id={row.id} flexShrink={0}>
    <box flexDirection="row" paddingRight={1}
      backgroundColor={props.active ? colors.selection : colors.background} onMouseDown={onLeftClick(props.select)}>
      <Line width={2} color={colors.accent}>{props.active ? "›" : ""}</Line>
      <Show when={row.credit} fallback={
        <Line grow>{row.title}<Show when={row.artist}>{artist =>
          <span style={{ fg: colors.muted }}>{"  "}{artist()}</span>
        }</Show></Line>
      }>
        <text fg={colors.text} flexGrow={1} flexBasis={0} minWidth={0} wrapMode="char">{row.title}</text>
      </Show>
      <Show when={row.count}>{count => <Line color={colors.muted}>{t(count())}</Line>}</Show>
    </box>
    <Show when={props.active}>
      <box paddingLeft={2}>
        <Show when={row.origin}>{origin => <Line color={colors.muted}>{origin().map(t).join(" · ")}</Line>}</Show>
        <box flexDirection="row" flexWrap="wrap" columnGap={1}>
          <For each={row.commands}>{command =>
            <Show when={command.key !== "return"}>
              <Button shortcut={command.key} label={t(command.label)} action={command.run} />
            </Show>
          }</For>
        </box>
      </box>
    </Show>
  </box>
}
