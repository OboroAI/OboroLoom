import { Show } from "solid-js"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { CardFrameProps } from "../types/tui"
import { Line } from "./controls"

export function CardFrame(props: CardFrameProps) {
  return (
    <box
      id={props.id}
      flexDirection="column"
      width={props.width}
      maxHeight={props.maxHeight}
      flexShrink={0}
      minWidth={0}
      backgroundColor={colors.surface}
      paddingX={props.roomy ? 2 : 1}
      paddingY={props.roomy ? 1 : 0}
      border
      borderStyle="rounded"
      borderColor={props.selected ? colors.accent : colors.border}
      onMouseDown={props.select ? onLeftClick(props.select) : undefined}
    >
      <box
        flexDirection="row"
        flexWrap={props.wrapTitle ? "no-wrap" : "wrap"}
        flexShrink={0}
        justifyContent="space-between"
        columnGap={1}
      >
        <Show
          when={props.wrapTitle}
          fallback={
            <Line>
              <strong>{props.title}</strong>
            </Line>
          }
        >
          <text
            fg={colors.text}
            selectable={false}
            wrapMode="word"
            flexGrow={1}
            flexBasis={0}
            minWidth={0}
          >
            <strong>{props.title}</strong>
          </text>
        </Show>
        {props.tools}
        <Show when={props.statusLabel}>
          <box flexDirection="row" gap={1} flexShrink={0}>
            <box paddingX={1} backgroundColor={colors.panel}>
              <Line color={props.statusColor}>{props.statusLabel}</Line>
            </box>
            <Show when={props.healthColor}>
              <Line color={props.healthColor}>●</Line>
            </Show>
          </box>
        </Show>
      </box>
      {props.children}
    </box>
  )
}
