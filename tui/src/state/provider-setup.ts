import { compactSetupActions } from "../constants/setup"
import type { ProviderSetupLayout, SetupEditorState } from "../types/setup"

export function createProviderSetupView(
  editor: SetupEditorState,
  layout: ProviderSetupLayout,
  t: (label: string) => string,
) {
  const fields = () => editor.form()?.fields ?? []
  const hint = () =>
    layout.roomyProviderSetup() ? editor.providerHint() : undefined

  const actionLabel = () => {
    const label = editor.actionLabel() ?? ""
    const compact = compactSetupActions[label] ?? label

    return t(layout.roomyProviderSetup() ? label : compact)
  }

  return {
    fields,
    hint,
    actionLabel,
    fieldHeight: () =>
      layout.providerSetupFieldRows(
        fields().length,
        Boolean(hint()),
        Boolean(editor.error()),
      ),
  }
}
