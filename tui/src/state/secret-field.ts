import { useKeyboard, usePaste } from "@opentui/solid"
import type { SetupFieldProps } from "../types/tui"

export function useSecretField(props: SetupFieldProps) {
  const { editor } = props
  const key = () => props.field.key
  const value = () => editor.values[key()] ?? ""
  const set = (value: string) => editor.setValue(key(), value)
  const active = () => editor.field() === key() && !editor.busy()

  useKeyboard(event => {
    if (!active() || event.defaultPrevented) return

    const { name, sequence, ctrl, meta, super: superKey } = event
    if (name === "return") {
      event.preventDefault()
      void editor.submit()
    } else if (name === "backspace") {
      set(Array.from(value()).slice(0, -1).join(""))
    } else if (ctrl && name === "u") {
      set("")
    } else if (!ctrl && !meta && !superKey && sequence && !/[\x00-\x1f\x7f]/.test(sequence)) {
      set(value() + sequence)
    }
  })

  usePaste(event => {
    if (!active() || event.defaultPrevented) return

    event.preventDefault()
    set(value() + new TextDecoder().decode(event.bytes).replace(/[\x00-\x1f\x7f]/g, ""))
  })

  return {
    mask: () => "•".repeat(Array.from(value()).length),
    placeholder: () => editor.hasSavedSecret(key()) ? "Saved · leave blank to keep" : props.field.example,
    focus: () => editor.focusField(key()),
  }
}
