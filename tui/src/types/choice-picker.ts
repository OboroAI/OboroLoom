import type { Accessor } from "solid-js"
import type { createChoicePicker } from "../state/choice-picker"
import type { StateProps } from "./tui"

export interface ChoicePickerOptions<T extends string> {
  choices: readonly { id: T; title: string; description: string }[]
  selected: Accessor<T>
  enabled?: (id: T) => boolean
  canSelect: Accessor<boolean>
  isOpen: Accessor<boolean>
  error: Accessor<string | undefined>
  save: (id: T) => Promise<void>
  close: () => void
  t: (label: string) => string
}

export type ChoiceModalProps = StateProps & {
  title: string
  picker: ReturnType<typeof createChoicePicker>
}
