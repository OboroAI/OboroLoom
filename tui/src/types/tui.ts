import type { Accessor, JSX } from "solid-js"
import type { searchTabs, tabs } from "../constants/tui"
import type { createTuiState } from "../state/tui"
import type { MusicCore, SearchResponse, Track } from "./core"

export type Tab = typeof tabs[number]
export type SearchTab = typeof searchTabs[number]
export type InfoTab = Exclude<Tab, SearchTab>
export type Overlay = "help" | "track"

export interface SearchView {
  query: string
  submitted: string
  results?: Track[]
  notice: string
}

export interface SearchStatus {
  pending: boolean
  reloading: boolean
  catalogStatus: string
  count: number
}

export interface SearchHistoryEntry {
  query: string
  count: number
}

export interface DiscoveryRun {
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
  width?: number
}

export type TuiState = ReturnType<typeof createTuiState>

export type AppProps = { core: MusicCore }
export type StateProps = { state: TuiState }
export type InfoPaneProps = StateProps & { tab: InfoTab }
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
  searchTab: Accessor<SearchTab | undefined>

  move: (amount: number) => void
  pageSize: Accessor<number>
  openTrack: () => void
}
