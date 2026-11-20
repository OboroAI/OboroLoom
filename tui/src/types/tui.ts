import type { JSX } from "solid-js"
import type { tabs } from "../constants/tui"
import type { createTuiState } from "../state/tui"
import type { MusicCore, SearchResponse, Track } from "./core"

export type Tab = typeof tabs[number]
export type SearchTab = "Discovery" | "Library"
export type InfoTab = Exclude<Tab, SearchTab>

export interface SearchView {
  query: string
  submitted: string
  results?: Track[]
  notice: string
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
export type SearchPaneProps = { state: TuiState }
export type InfoPaneProps = SearchPaneProps & { tab: InfoTab }
export type TrackDetailsProps = { track: Track }
