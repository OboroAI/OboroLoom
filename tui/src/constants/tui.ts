export const colors = {
  background: "#131119", panel: "#1E1B27", border: "#3F384D",
  text: "#EDE8F5", muted: "#A9A1B8", accent: "#CDBBFF",
}

export const tabs = ["Discovery", "Library", "Memory", "Model", "Providers", "Settings"] as const
export const historyLimit = 10

export const shortcuts = [
  ["1–6", "Open a tab"], ["Tab / Shift+Tab", "Switch tabs"],
  ["← / →", "Switch tabs outside search"], ["/", "Focus search"],
  ["Enter", "Search or open track details"], ["↑ / ↓   j / k", "Select a track"],
  ["PgUp / PgDn", "Move by a page"], ["r in Settings", "Reload the catalog"],
  ["Esc", "Leave search, close details or cancel a search"],
  ["?", "Show shortcuts"], ["q / Ctrl+C", "Quit"],
]

export const catalogSourceLabels = {
  argument: "--catalog",
  environment: "OBORO_MUSIC_CATALOG",
  default: "Default path",
}
