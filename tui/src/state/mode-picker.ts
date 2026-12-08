import { modelCards } from "../constants/models"
import type { ModePickerOptions } from "../types/mode-picker"
import { createChoicePicker } from "./choice-picker"

export function createModePicker({
  setup,
  available,
  isOpen,
  close,
  t,
}: ModePickerOptions) {
  return createChoicePicker({
    choices: modelCards,
    selected: setup.activeModel,
    enabled: (model) => model === "metadata" || available(model),
    canSelect: setup.canConfigure,
    isOpen,
    error: setup.error,
    save: (model) => setup.configure({ model }),
    close,
    t,
  })
}
