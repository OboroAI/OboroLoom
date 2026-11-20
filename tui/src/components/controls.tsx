import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { ButtonProps, LineProps } from "../types/tui"

export function Line(props: LineProps) {
  return <text fg={props.color ?? colors.text} wrapMode="none" truncate selectable={false}
    height={1} flexGrow={props.grow ? 1 : 0} flexBasis={props.grow ? 0 : undefined}
    flexShrink={props.grow ? 1 : 0} minWidth={0} width={props.width}>{props.children}</text>
}

export function Button(props: ButtonProps) {
  return <box backgroundColor={props.disabled ? colors.background : props.active ? colors.accent : colors.panel} height={1}
    width={props.width} paddingX={1} flexShrink={0} overflow="hidden"
    onMouseDown={onLeftClick(() => {
      if (!props.disabled) props.action()
    }, true)}>
    <Line color={props.active && !props.disabled ? colors.background : colors.muted}>{props.label}</Line>
  </box>
}

export function Action(props: ButtonProps) {
  return <box flexDirection="row" height={1} flexShrink={0}>
    <Button {...props} />
  </box>
}
