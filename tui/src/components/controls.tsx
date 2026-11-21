import { Show } from "solid-js"
import { createButtonState } from "../state/pointer"
import type { ButtonProps, LineProps } from "../types/tui"
import { colors } from "../constants/tui"

export function Line(props: LineProps) {
  return <text fg={props.color ?? colors.text} wrapMode="none" truncate selectable={false}
    height={1} flexGrow={props.grow ? 1 : 0} flexBasis={props.grow ? 0 : undefined}
    flexShrink={props.grow ? 1 : 0} minWidth={0} width={props.width}>{props.children}</text>
}

export function Button(props: ButtonProps) {
  const button = createButtonState(props)

  return <box height={1} width={props.width} paddingX={1} flexShrink={0} overflow="hidden"
    backgroundColor={button.background()} onMouseOver={button.enter} onMouseOut={button.leave} onMouseDown={button.press}>
    <Line color={button.foreground()}>
      <Show when={props.shortcut}>
        <span style={{ fg: button.keyColor() }}>{props.shortcut}{props.label && " "}</span>
      </Show>
      {props.label}
    </Line>
  </box>
}

export function Action(props: ButtonProps) {
  return <box flexDirection="row" height={1} flexShrink={0}>
    <Button {...props} />
  </box>
}
