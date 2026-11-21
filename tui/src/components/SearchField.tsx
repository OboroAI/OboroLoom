import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"

export function SearchField({ state }: StateProps) {
  return <box height={1} flexShrink={0} flexDirection="row" backgroundColor={colors.panel}>
    <box width={3} alignItems="center" backgroundColor={state.editing() ? colors.accent : colors.panel}
      onMouseDown={onLeftClick(state.focusSearch)}>
      <Line color={state.editing() ? colors.background : colors.accent}>/</Line>
    </box>
    <input id="search" flexGrow={1} flexBasis={0} minWidth={1} focused={state.editing()}
      value={state.query()} placeholder={state.searchPlaceholder()}
      textColor={colors.text} focusedTextColor={colors.text} placeholderColor={colors.muted}
      backgroundColor={colors.panel} focusedBackgroundColor={colors.panel} cursorColor={colors.accent}
      onMouseDown={onLeftClick(state.focusSearch)} onInput={state.setQuery} onSubmit={state.submit} />
    <Button label={state.t(state.layout.searchLabel())} action={state.submitCurrentQuery} />
  </box>
}
