export const navigationGroups = [
  { id: "music", label: "Music", tabs: ["Discovery", "Library", "Memory"] },
  { id: "system", label: "System", tabs: ["Providers", "Model", "Settings"] },
] as const

export const navigationTabs = navigationGroups.flatMap(group => group.tabs)

export const navigationLayout = {
  expandedWidth: 112,
  expandedHeight: 14,
  panelWidth: 24,
  sectionGap: 1,
  contentPadding: 1,
  separatorHeight: 12,
  menuHeight: 11,
} as const

export const navigationSymbols = { expand: "»", collapse: "«", selected: "▸" } as const
