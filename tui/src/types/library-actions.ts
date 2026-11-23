import type { Accessor } from "solid-js"
import type { createSearchState } from "../state/search"
import type { MusicCore, Track } from "./core"
import type { SetupEditorState } from "./setup"
import type { Tab } from "./tui"

export interface DiscoveryActionsOptions {
  core: Accessor<MusicCore>
  search: ReturnType<typeof createSearchState>
  editor: SetupEditorState
  navigate: (tab: Tab) => void
  selected: Accessor<Track | undefined>
  resetSelection: () => void
}

export interface LibraryActionsOptions extends DiscoveryActionsOptions {
  tab: Accessor<Tab>
}
