import { appTitle } from "./app"

export const navigationGroups = [
  { id: "music", label: "Music", tabs: ["Discovery", "Library", "Memory"] },
  {
    id: "system",
    label: "System",
    tabs: ["Providers", "Models & Modes", "Settings"],
  },
] as const

export const navigationTabs = navigationGroups.flatMap((group) => group.tabs)

export const navigationLayout = {
  expandedWidth: 112,
  expandedHeight: 14,
  // Reserve the left padding, gap, collapse button and right border around the title.
  panelWidth: Math.max(24, appTitle.length + 6),
  sectionGap: 1,
  contentPadding: 1,
  separatorHeight: 12,
  menuHeight: 11,
} as const

export const navigationSymbols = {
  expand: "»",
  collapse: "«",
  selected: "▸",
} as const
