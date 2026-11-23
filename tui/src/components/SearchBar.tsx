import { Show } from "solid-js"
import { colors, layout } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"

export function SearchBar({ state }: StateProps) {
  return (
    <box
      height={1}
      flexShrink={0}
      width="100%"
      maxWidth={layout.searchBarWidth}
      flexDirection="row"
      columnGap={1}
    >
      <box
        flexDirection="row"
        flexGrow={1}
        flexBasis={0}
        minWidth={0}
        backgroundColor={colors.panel}
        paddingLeft={1}
      >
        <Line color={state.editing() ? colors.accent : colors.muted} width={2}>
          /
        </Line>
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
          focusedBackgroundColor={colors.panel}
          cursorColor={colors.accent}
          onMouseDown={onLeftClick(state.focusSearch)}
          onInput={state.setQuery}
          onSubmit={state.submit}
        />
        <Button
          label={state.t(state.layout.searchLabel())}
          action={state.submitCurrentQuery}
        />
      </box>
      <Show when={state.searchTab() === "Discovery"}>
        <Button
          label={state.t(state.layout.optionsLabel())}
          action={() => state.actions.openOptions()}
        />
      </Show>
    </box>
  )
}
