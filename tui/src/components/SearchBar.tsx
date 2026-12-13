import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { StateProps } from "../types/tui"
import { Button } from "./controls"

export function SearchBar({ state }: StateProps) {
  return (
    <box height={1} flexShrink={0} flexDirection="row" gap={1}>
      <box
        flexDirection="row"
        flexGrow={1}
        flexBasis={0}
        minWidth={0}
        backgroundColor={state.editing() ? colors.fieldFocus : colors.panel}
        paddingLeft={1}
        onMouseDown={onLeftClick(state.focusSearch)}
      >
        <input
          id="search"
          flexGrow={1}
          flexBasis={0}
          minWidth={1}
          focused={state.editing()}
          value={state.query()}
          placeholder={state.searchPlaceholder()}
          textColor={colors.text}
          focusedTextColor={colors.text}
          placeholderColor={colors.muted}
          backgroundColor={colors.panel}
          focusedBackgroundColor={colors.fieldFocus}
          cursorColor={colors.accent}
          onInput={state.setQuery}
          onSubmit={state.submit}
        />
      </box>
      <Button
        paddingX={state.layout.search.controlPadding()}
        label={state.submitLabel()}
        action={state.submitCurrentQuery}
        active
        hoverable
      />
      <Button
        paddingX={state.layout.search.controlPadding()}
        label={state.optionLabel()}
        action={state.openSearchOptions}
        hoverable
      />
    </box>
  )
}
