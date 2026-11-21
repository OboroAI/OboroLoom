import type { SearchRequest } from "./search"
import type { Accessor, JSX } from "solid-js"
import type { setupForms } from "../constants/setup"
import type { searchTabs, tabs } from "../constants/tui"
import type { createSetupEditor } from "../state/setup-editor"
import type { createTuiState } from "../state/tui"
import type { MusicCore, SearchResponse, Track } from "./core"

export type Tab = typeof tabs[number]
export type SearchTab = typeof searchTabs[number]
export type InfoTab = Exclude<Tab, SearchTab | "Providers">
export type Overlay = "help" | "track"
export type SetupFormMode = keyof typeof setupForms
export type SetupFormField = typeof setupForms[SetupFormMode]["fields"][number]["key"]
export type SetupFormValues = Partial<Record<SetupFormField, string>>
export type SetupEditorState = ReturnType<typeof createSetupEditor>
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
  shortcut?: string
  label: string
  action: () => void
  active?: boolean
  disabled?: boolean
  width?: number
}

export interface RecordSleeveProps {
  label: string
  open: () => void
}

export interface ShortcutGroupProps {
  title: string
  rows: readonly (readonly [string, string])[]
  t: (label: string) => string
  columns: boolean
}

export interface KeyCommand {
  shortcut: string
  label: string
  action: () => void
}

export type TuiState = ReturnType<typeof createTuiState>

export type AppProps = { core: MusicCore }
export type StateProps = { state: TuiState }
export type InfoPaneProps = StateProps & { tab: InfoTab }
export type SetupEditorProps = { editor: SetupEditorState; t: (label: string) => string }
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
  showDuration: boolean
  select: () => void
}

export interface KeyboardActions {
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
  trackShortcut: (key: string) => boolean
  setupShortcut: (key: string) => boolean
  openConnectCatalog: () => void
  openAddTrack: () => void
  resetCatalog: () => void
  searchTab: Accessor<SearchTab | undefined>

  move: (amount: number) => void
  pageSize: Accessor<number>
  openTrack: () => void
}
