import type { Accessor } from "solid-js"
import type { createNavigationState } from "../state/navigation"
import type { StateProps, Tab } from "./tui"

export type NavigationState = ReturnType<typeof createNavigationState>

export interface NavigationOptions {
  tab: Accessor<Tab>
  blocked: Accessor<boolean>
  navigate: (tab: Tab) => void
  leaveInput: () => void
  extraFooterRows: Accessor<number>
}

export interface ContentViewport {
  contentWidth: Accessor<number>
  contentHeight: Accessor<number>
}

export type NavigationPanelProps = StateProps & { floating?: boolean }
