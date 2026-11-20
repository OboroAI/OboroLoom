import { MouseButton } from "@opentui/core"
import { colors } from "../constants/tui"
import type { ButtonProps, LineProps } from "../types/tui"

export function Line(props: LineProps) {
  return <text fg={props.color ?? colors.text} wrapMode="none" truncate selectable={false}
    height={1} flexGrow={props.grow ? 1 : 0} flexBasis={props.grow ? 0 : undefined}
    flexShrink={props.grow ? 1 : 0} minWidth={0} width={props.width}>{props.children}</text>
}

export function Button(props: ButtonProps) {
  return <box backgroundColor={props.active ? colors.accent : colors.panel} height={1}
    width={props.width} paddingX={1} flexShrink={0} overflow="hidden"
    onMouseDown={(event) => { if (event.button === MouseButton.LEFT) props.action() }}>
    <Line color={props.active ? colors.background : colors.muted}>{props.label}</Line>
  </box>
}
