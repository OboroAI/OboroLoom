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
    cycle: (offset: number) => editor.cycleOptions(field.key, offset),
    background: () =>
      props.roomy && focused() ? colors.fieldFocus : colors.panel,
    placeholder: () =>
      field.secret && editor.hasSavedSecret(field.key)
        ? t("Saved · leave blank to keep")
        : field.example
          ? t(field.example)
          : undefined,
  }
}
