import { onLeftClick } from "../state/pointer"
import { createShellButtonState } from "../state/shell-button"
import type { ButtonProps } from "../types/tui"
import { Line } from "./controls"

export function ShellButton(props: ButtonProps) {
  const state = createShellButtonState(props)

  return <box height={1} width={props.width} flexShrink={0} paddingX={1}
    backgroundColor={state.background()} onMouseOver={state.enter} onMouseOut={state.leave}
    onMouseDown={onLeftClick(state.activate, true)}>
    <Line color={state.foreground()}>{props.label}</Line>
  </box>
}
