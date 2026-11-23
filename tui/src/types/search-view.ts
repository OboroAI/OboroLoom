import type { Accessor } from "solid-js"
import type { createSearchState } from "../state/search"
import type { useTuiLayout } from "../state/layout"
import type { MusicCore } from "./core"
import type { Tab } from "./tui"

export interface SearchViewOptions {
  core: Accessor<MusicCore>
  tab: Accessor<Tab>
  search: ReturnType<typeof createSearchState>
  layout: ReturnType<typeof useTuiLayout>
  reloading: Accessor<boolean>
  t: (label: string) => string
}
