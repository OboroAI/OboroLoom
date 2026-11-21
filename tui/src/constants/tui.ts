export const colors = {
  background: "#131119", panel: "#1E1B27", border: "#3F384D",
  text: "#EDE8F5", muted: "#A9A1B8", accent: "#CDBBFF",
}

export const searchTabs = ["Discovery", "Library"] as const
export const tabs = [...searchTabs, "Memory", "Model", "Providers", "Settings"] as const
export const fullTabGroups = [tabs]
export const splitTabGroups = [tabs.slice(0, 3), tabs.slice(3)]

export const historyLimit = 10
export const scrollStep = 3

export const layout = {
  minWidth: 22,
  minHeight: 8,

  fullTabsWidth: 56,
  compactTabsWidth: 28,
  compactTabsHeight: 10,

  trackDetailsWidth: 92,
  trackDetailsHeight: 13,
  trackSidebarWidth: 29,
  trackArtistWidth: 32,
  trackDurationWidth: 53,

  searchBarWidth: 94,
  searchLabelWidth: 40,
  searchOptionsWidth: 36,
  discoveryActionsWidth: 30,
  libraryActionsWidth: 50,
  reloadLabelWidth: 34,
  providerColumnsWidth: 82,
  providerContentWidth: 94,
  providerActionLabelWidth: 26,

  fullFooterWidth: 53,
  compactFooterWidth: 26,

  searchMarginHeight: 13,
  searchResultsMarginHeight: 18,
  infoPaddingHeight: 11,
}

export const shortcuts = [
  ["1–6", "Open a tab"], ["Tab / Shift+Tab", "Switch tabs"],
  ["← / →", "Switch tabs outside text fields"], ["/", "Focus search"],
  ["Enter", "Search or open track details"], ["↑ / ↓   j / k", "Select a track"],
  ["o in Discovery", "Search options: reference, fragment, description and filters"],
  ["x / r in Discovery", "Cancel the running search or reset completed results"],
  ["l / d / n in Discovery", "Like, dislike or mark the selected track as known"],
  ["s / f in Library", "Find similar recordings or choose a fragment"],
  ["↑↓ / Enter in Memory", "Select a saved search or like and replay its settings"],
  ["o / p / d in Memory", "Edit request, play a favorite or remove its rating"],
  ["y in Memory", "Play the available tracks in the smart queue"],
  ["g / i / b in Library", "Change category, import music or build its vector index"],
  ["y in Library", "Create a smart queue and display it in Memory"],
  ["p / e on a track", "Play audio or a catalog link / load credits and links"],
  ["PgUp / PgDn", "Move by a page"], ["r in Settings", "Reload the catalog"],
  ["c in Settings", "Connect a JSON catalog"], ["a in Library or Settings", "Add a track"],
  ["d in Settings", "Use the default catalog"],
  ["l / t in Providers", "Toggle or test ListenBrainz"],
  ["m / c / u in Model", "Select metadata, CLAP or Music-CLAP"],
  ["d / e in Model", "Change search depth or edit audio runtime"],
  ["p / v / t in Model", "Download model weights, check model or download Russian weights"],
  ["Tab / Shift+Tab in forms", "Switch fields"], ["Enter in forms", "Save"],
  ["Esc", "Close the current view or cancel a search"],
  ["?", "Show shortcuts"], ["q / Ctrl+C", "Quit"],
]

export const catalogSourceLabels = {
  argument: "--catalog",
  environment: "OBORO_MUSIC_CATALOG",
  settings: "TUI settings",
  default: "Default path",
}
