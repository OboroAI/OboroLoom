import { Show } from "solid-js"
import { colors } from "../constants/tui"
import { createButtonState } from "../state/button"
import { onLeftClick } from "../state/pointer"
import type { ButtonProps, LineProps } from "../types/tui"

export function Line(props: LineProps) {
  return (
    <text
      fg={props.color ?? colors.text}
      wrapMode="none"
      truncate
      selectable={false}
      height={1}
      flexGrow={props.grow ? 1 : 0}
      flexBasis={props.grow ? 0 : undefined}
      flexShrink={props.grow ? 1 : 0}
      minWidth={0}
      width={props.width}
      onMouseDown={props.onMouseDown}
    >
      {props.children}
    </text>
  )
}

export function Button(props: ButtonProps) {
  const state = createButtonState(props)

  return (
    <box
      backgroundColor={state.background()}
      height={props.description ? "auto" : 1}
      width={props.width}
      paddingX={props.paddingX ?? 1}
      paddingY={props.paddingY}
      flexGrow={props.fill ? 1 : 0}
      alignItems={props.fill ? "center" : "stretch"}
      flexShrink={0}
      overflow={props.appearance === "shell" ? "visible" : "hidden"}
      onMouseOver={state.enter}
      onMouseOut={state.leave}
      onMouseDown={onLeftClick(state.activate, true)}
    >
      <Line color={state.foreground()} grow={props.width !== undefined}>
        {props.label}
      </Line>
      <Show when={props.description}>
        {(description) => (
          <text
            marginLeft={2}
            fg={state.descriptionColor()}
            wrapMode="word"
            selectable={false}
          >
            {description()}
          </text>
        )}
      </Show>
    </box>
  )
}

export function Action(props: ButtonProps) {
  return (
    <box flexDirection="row" height={1} flexShrink={0}>
      <Button {...props} />
    </box>
  )
}
