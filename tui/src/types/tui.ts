import type { SearchRequest } from "./search"
import type { Accessor, JSX } from "solid-js"
import type { setupForms } from "../constants/setup"
import type { searchTabs, tabs } from "../constants/tui"
import type { createSetupEditor } from "../state/setup-editor"
import type { createTuiState } from "../state/tui"
import type { MusicCore, SearchResponse, Track } from "./core"
import type { ProviderCardId, ProviderEditField, ProviderEditorId } from "./integrations"
import type { providerFormActions } from "../constants/providers"
import type { createDiscoverySetup } from "../state/discovery-setup"
import type { NavigationState } from "./navigation"

export type Tab = typeof tabs[number]
export type SearchTab = typeof searchTabs[number]
export type InfoTab = Exclude<Tab, SearchTab | "Providers">
export type Overlay = "help" | "track"
export type StandardSetupForm = keyof typeof setupForms
export type SetupFormMode = StandardSetupForm | "provider"
export type SetupFormField = typeof setupForms[StandardSetupForm]["fields"][number]["key"] | ProviderEditField
export type SetupFormValues = Partial<Record<SetupFormField, string>>
export type SetupFormAction = typeof providerFormActions[number]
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

export interface SearchView {
  query: string
  submitted: string
  results?: Track[]
  notice: string
}

export interface SearchStatus {
  progress?: string
  pending: boolean
  reloading: boolean
  count: number
}

export interface DiscoveryRun {
  request: SearchRequest
  searchId?: string
  normalizedText?: string
  query: string
  stats: SearchResponse["stats"]
  model?: string
  providers: SearchResponse["providers"]
}

export interface LineProps {
  children: JSX.Element
  color?: string
  grow?: boolean
  width?: number
}

export interface ButtonProps {
  label: string
  action: () => void
  active?: boolean
  disabled?: boolean
  hoverable?: boolean
  tone?: "success" | "danger"
  width?: number
}

export interface ProviderCardProps {
  id: ProviderCardId
  title: string
  description: string
  enabled: boolean
  selected: boolean
  statusLabel: string
  healthColor: string
  saveError?: string
  actions: ButtonProps[]
  select: () => void
}

export type ProviderCardViewProps = ProviderCardProps & { width: number; roomy: boolean }
export type ProviderDialogProps = StateProps & { title: string; children: JSX.Element }

export interface ProvidersStateOptions {
  core: Accessor<MusicCore>
  setup: ReturnType<typeof createDiscoverySetup>
  openCatalog: () => void
  openImport: () => void
  openProvider: (id: ProviderEditorId, name: string) => void
  testLabel: () => string
  connectLabel: () => string
  scrollAlignment: () => "start" | "nearest"
  t: (label: string) => string
}

export type TuiState = ReturnType<typeof createTuiState>

export type AppProps = { core: MusicCore }
export type StateProps = { state: TuiState }
export type InfoPaneProps = StateProps & { tab: InfoTab }
export type SetupEditorProps = { editor: SetupEditorState; t: (label: string) => string }
export type SetupFieldProps = SetupEditorProps & { field: SetupFieldDefinition }
export type SetupInputProps = SetupFieldProps & { framed?: boolean }
export type TrackDetailsProps = { track: TrackDisplay }

export interface TrackDisplay {
  title: string
  artist: string
  album?: string
  genre?: string
  duration?: string
}

export interface TrackRowProps {
  track: Track
  active: boolean
  showArtist: boolean
  showDuration: boolean
  select: () => void
}

export interface KeyboardActions {
  navigation: NavigationState
  quit: () => void
  escape: () => void
  cycle: (offset: number) => void
  editing: Accessor<boolean>

  toggleHelp: () => void
  focusSearch: () => void
  navigate: (tab: Tab) => void
  overlay: Accessor<Overlay | undefined>
  tab: Accessor<Tab>
  reloadCatalog: () => Promise<void>
  setupEditor: SetupEditorState
  setupShortcut: (key: string) => boolean
  openConnectCatalog: () => void
  openAddTrack: () => void
  resetCatalog: () => void
  searchTab: Accessor<SearchTab | undefined>

  move: (amount: number) => void
  pageSize: Accessor<number>
  openTrack: () => void
}
