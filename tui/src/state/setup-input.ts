import type { InputRenderable } from "@opentui/core"
import { colors } from "../constants/tui"
import type { SetupInputProps } from "../types/setup"

export function useSetupInput(props: SetupInputProps) {
  const { editor, field, t } = props
  const focused = () => editor.field() === field.key && !editor.busy()
  let input: InputRenderable | undefined

  function focus() {
    if (editor.busy()) return

    editor.focusField(field.key)
    input?.focus()
  }

  return {
    focused,
    focus,
    setInput: (renderable: InputRenderable) => {
      input = renderable
    },
    value: () => editor.values[field.key] ?? "",
    setValue: (value: string) => editor.setValue(field.key, value),
    background: () =>
      props.framed && focused() ? colors.fieldFocus : colors.panel,
    placeholder: () =>
      t(
        field.secret && editor.hasSavedSecret(field.key)
          ? "Saved · leave blank to keep"
          : field.example,
      ),
  }
}
