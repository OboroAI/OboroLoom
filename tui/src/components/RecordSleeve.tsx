import { For } from "solid-js"
import { recordEdge, sleeveFor } from "../constants/record-sleeves"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { RecordSleeveProps } from "../types/tui"
import { Line } from "./controls"

export function RecordSleeve(props: RecordSleeveProps) {
  const print = () => sleeveFor(props.label)

  return <box width={28} height={10} flexShrink={0} onMouseDown={onLeftClick(() => props.open(), true)}>
    <For each={recordEdge}>{(grooves, row) =>
      <Line color={print().ink}>{print().rows[row()]}<span style={{ fg: colors.muted }}>{grooves}</span></Line>
    }</For>
    <Line color={colors.text}><span style={{ fg: colors.accent }}>↵ </span>{props.label}</Line>
  </box>
}
