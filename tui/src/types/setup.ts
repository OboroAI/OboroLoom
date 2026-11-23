import type { useTuiLayout } from "../state/layout"
import type { setupForms } from "../constants/setup"
import type { providerFormActions } from "../constants/providers"
import type { createSetupEditor } from "../state/setup-editor"
import type { MusicCore } from "./core"
import type {
  ProviderEditField,
  ProviderEditorId,
  ProviderFormValues,
} from "./integrations"
import type { SearchRequest } from "./search"

export type StandardSetupForm = keyof typeof setupForms
export type SetupFormMode = StandardSetupForm | "provider"
export type SetupFormField =
  | (typeof setupForms)[StandardSetupForm]["fields"][number]["key"]
  | ProviderEditField
export type SetupFormValues = Partial<Record<SetupFormField, string>>
export type SetupFormAction = (typeof providerFormActions)[number]
export type SetupFormFocus = SetupFormField | SetupFormAction
export type SetupEditorState = ReturnType<typeof createSetupEditor>
export interface SetupFieldDefinition {
  key: SetupFormField
  label: string
  example: string
  secret?: boolean
  optional?: boolean
}
export interface SetupFormDefinition {
  title: string
  action: string
  fields: readonly SetupFieldDefinition[]
}
export type SetupArea = "Providers" | "Model"
export type SetupJob = { area: SetupArea; controller: AbortController }

export interface SetupSaveOptions {
  core: MusicCore
  values: SetupFormValues
  provider?: ProviderEditorId
  initialProvider?: ProviderFormValues
  connectProvider: boolean
  focusField: (key: SetupFormField) => void
  onRequest: (request: SearchRequest) => void
}

export type SetupEditorProps = {
  editor: SetupEditorState
  t: (label: string) => string
}
export type SetupFieldProps = SetupEditorProps & { field: SetupFieldDefinition }
export type SetupInputProps = SetupFieldProps & { framed?: boolean }

export type ProviderSetupLayout = Pick<
  ReturnType<typeof useTuiLayout>,
  "roomyProviderSetup" | "providerSetupFieldRows"
>
