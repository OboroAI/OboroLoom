import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import { useSetupInput } from "../state/setup-input"
import type { SetupInputProps } from "../types/setup"

export function SetupInput(props: SetupInputProps) {
  const input = useSetupInput(props)

  return (
    <box
      flexDirection="row"
      flexGrow={props.framed ? 0 : 1}
      flexBasis={props.framed ? undefined : 0}
      minWidth={1}
      height={props.framed ? 3 : 1}
      border={props.framed ? true : []}
      borderStyle="rounded"
      paddingX={props.framed ? 1 : 0}
      borderColor={input.focused() ? colors.accent : colors.border}
      backgroundColor={input.background()}
      onMouseDown={onLeftClick(input.focus, true)}
    >
      <input
        ref={input.setInput}
        flexGrow={1}
        flexBasis={0}
        minWidth={1}
        focused={input.focused()}
        value={input.value()}
        placeholder={input.placeholder()}
        textColor={colors.text}
        focusedTextColor={colors.text}
        placeholderColor={colors.muted}
        backgroundColor={input.background()}
        focusedBackgroundColor={input.background()}
        cursorColor={colors.accent}
        onMouseDown={onLeftClick(input.focus)}
        onInput={input.setValue}
        onSubmit={props.editor.submit}
      />
    </box>
  )
}
