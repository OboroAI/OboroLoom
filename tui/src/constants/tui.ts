export const colors = {
  background: "#181B19",
  panel: "#232824",
  border: "#425048",
  text: "#EDEBE1",
  muted: "#A7B1A6",
  accent: "#B6D5AF",
  selection: "#354638",
  warning: "#E6BF83",
  danger: "#F0A598",
}

export const searchTabs = ["Discovery", "Library"] as const
export const tabs = [...searchTabs, "Memory", "Model", "Providers", "Settings"] as const

export const scrollStep = 3

export const layout = {
  minWidth: 22,
  minHeight: 8,
  wordmarkWidth: 14,
  trackDetailsWidth: 92,
  trackDetailsHeight: 13,
  trackDurationWidth: 53,
  searchLabelWidth: 40,
  searchMarginHeight: 13,
  infoPaddingHeight: 11,
  helpColumnsWidth: 76,
}

export const catalogSourceLabels = {
  argument: "--catalog",
  environment: "OBORO_MUSIC_CATALOG",
  settings: "TUI settings",
  default: "Default path",
}
