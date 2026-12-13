import type { MouseEvent } from "@opentui/core"
import type { SetupEditorState } from "./setup"
import type { SearchRequest } from "./search"
import type { Accessor, JSX } from "solid-js"
import type { searchTabs, tabs } from "../constants/tui"
import type { createTuiState } from "../state/tui"
import type { MusicCore, SearchResponse, Track } from "./core"
import type { ProviderCardId, ProviderEditorId } from "./integrations"
import type { createDiscoverySetup } from "../state/discovery-setup"
import type { NavigationState } from "./navigation"

export type Tab = (typeof tabs)[number]
export type SearchTab = (typeof searchTabs)[number]
export type InfoTab = Exclude<Tab, SearchTab | "Providers" | "Models & Modes">
export type Overlay = "help" | "track" | "downloads" | "modes" | "depth"
export interface ModalLayerProps {
  children: JSX.Element
}
export interface SurfaceBorderProps {
  color: string
}
export interface ShortcutGroup {
  title: string
  items: [string, string][]
}
export interface SearchView {
  query: string
  submitted: string
  results?: Track[]
  notice: string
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
  onMouseDown?: (event: MouseEvent) => void
}

export interface ButtonProps {
  appearance?: "control" | "shell"
  fill?: boolean
  label: string
  description?: string
  paddingX?: number
  paddingY?: number
  color?: string
  action: () => void
  active?: boolean
  disabled?: boolean
  hoverable?: boolean
  tone?: "success" | "danger"
  width?: number
}

export interface CardFrameProps {
  id: string
  title: string
  wrapTitle?: boolean
  tools?: JSX.Element
  maxHeight?: number | "100%"
  width?: number
  roomy: boolean
  selected?: boolean
  statusLabel?: string
  statusColor?: string
  healthColor?: string
  select?: () => void
  children: JSX.Element
}

export interface SettingsCardProps
  extends Pick<CardFrameProps, "id" | "title" | "healthColor" | "select"> {
  description: string
  selected: boolean
  statusLabel: string
  statusColor: string
  saveError?: string
  actions: ButtonProps[]
  trailingAction?: ButtonProps
}

export type SettingsCardViewProps = SettingsCardProps & {
  width: number
  roomy: boolean
}

export type ProviderCardProps = Omit<
  SettingsCardProps,
  "id" | "statusColor"
> & {
  id: ProviderCardId
  enabled: boolean
  healthColor: string
}

export type ProviderCardViewProps = ProviderCardProps &
  Pick<SettingsCardViewProps, "width" | "roomy">
export type ProviderDialogProps = StateProps & {
  title: string
  children: JSX.Element
}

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
export type TrackDetailsProps = StateProps & {
  track: TrackDisplay
  width?: number
}

export interface TrackDisplay {
  title: string
  artist: string
  playLabel?: string
  fields: { label: string; value: string }[]
  badge?: string
}

export interface TrackRowProps {
  track: Track
  active: boolean
  showArtist: boolean
  showTime: boolean
  showCount: boolean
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
  downloadKey: (name: string, shift: boolean) => void
  pickerKey: (name: string, shift: boolean) => void
  helpKey: (name: string) => void
  removalOpen: () => boolean
  removalKey: (name: string) => void
  tab: Accessor<Tab>
  reloadCatalog: () => Promise<void>
  setupEditor: SetupEditorState
  setupModalOpen: Accessor<boolean>
  setupShortcut: (key: string) => boolean
  openConnectCatalog: () => void
  openAddTrack: () => void
  resetCatalog: () => void
  searchTab: Accessor<SearchTab | undefined>

  move: (amount: number) => void
  pageSize: Accessor<number>
  openTrack: () => void
}
