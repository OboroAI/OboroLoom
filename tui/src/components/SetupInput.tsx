import { Show } from "solid-js"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { SetupInputProps } from "../types/tui"
import { SecretField } from "./SecretField"

export function SetupInput(props: SetupInputProps) {
  const { editor, field, t } = props
  const focused = () => editor.field() === field.key && !editor.busy()
  const focus = () => editor.focusField(field.key)
  const background = () => props.framed && focused() ? colors.fieldFocus : colors.panel

  return (
    <box flexDirection="row" flexGrow={props.framed ? 0 : 1}
      flexBasis={props.framed ? undefined : 0} minWidth={1}
      height={props.framed ? 3 : 1} border={props.framed ? true : []} borderStyle="rounded"
      paddingX={props.framed ? 1 : 0} borderColor={focused() ? colors.accent : colors.border}
      backgroundColor={background()} onMouseDown={onLeftClick(focus)}>
      <Show when={field.secret} fallback={
        <input flexGrow={1} flexBasis={0} minWidth={1} focused={focused()}
          value={editor.values[field.key] ?? ""} placeholder={t(field.example)}
          textColor={colors.text} focusedTextColor={colors.text} placeholderColor={colors.muted}
          backgroundColor={background()} focusedBackgroundColor={background()} cursorColor={colors.accent}
          onMouseDown={onLeftClick(focus)} onInput={value => editor.setValue(field.key, value)}
          onSubmit={editor.submit} />
      }>
        <SecretField field={field} editor={editor} t={t} />
      </Show>
    </box>
  )
}
