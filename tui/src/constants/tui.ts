export const colors = {
  background: "#131119",
  panel: "#1E1B27",
  border: "#3F384D",
  text: "#EDE8F5",
  muted: "#A9A1B8",
  accent: "#CDBBFF",
  hover: "#39304B",
  accentHover: "#E0D3FF",
  fieldFocus: "#302740",
  error: "#F6ABB8",
  modalBackdrop: "#000000",
  success: "#A8D5AD",
  warning: "#E7C884",
}

export const buttonTones = {
  success: { background: colors.success, hover: "#BFE6C3" },
  danger: { background: colors.error, hover: "#FFC4CE" },
}

export const searchTabs = ["Discovery", "Library"] as const
export const tabs = [
  ...searchTabs,
  "Memory",
  "Model",
  "Providers",
  "Settings",
] as const

export const historyLimit = 10
export const scrollStep = 3

export const layout = {
  minWidth: 22,
  minHeight: 8,
  footerActionsPadding: 6,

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
  providerMinCardWidth: 50,
  providerGridGap: 2,
  providerDescriptionGap: 1,
  providerActionRowGap: 1,
  providerModalBackgroundOpacity: 0.4,
  providerActionLabelWidth: 34,
  providerSetupWidth: 68,
  providerRoomyWidth: 42,
  providerRoomyHeight: 18,
  providerDialogFrameHeight: 12,
  providerStackedFormHeight: 25,
  providerSetupHintRows: 3,

  searchMarginHeight: 13,
  searchResultsMarginHeight: 18,
  infoPaddingHeight: 11,
}

export const shortcuts = [
  ["[", "Toggle navigation"],
  [
    "↑↓ / ←→ / Enter in menu",
    "Select a section, switch group or open the section",
  ],
  ["1–6", "Open a tab"],
  ["Tab / Shift+Tab", "Switch tabs"],
  ["← / →", "Switch tabs outside text fields"],
  ["/", "Focus search"],
  ["Enter", "Search or open track details"],
  ["↑ / ↓   j / k", "Select a track"],
  [
    "o in Discovery",
    "Search options: reference, fragment, description and filters",
  ],
  [
    "x / r in Discovery",
    "Cancel the running search or reset completed results",
  ],
  [
    "l / d / n in Discovery",
    "Like, dislike or mark the selected track as known",
  ],
  ["s / f in Library", "Find similar recordings or choose a fragment"],
  [
    "↑↓ / Enter in Memory",
    "Select a saved search or like and replay its settings",
  ],
  ["o / p / d in Memory", "Edit request, play a favorite or remove its rating"],
  ["y in Memory", "Play the available tracks in the smart queue"],
  [
    "g / i / b in Library",
    "Change category, import music or build its vector index",
  ],
  ["y in Library", "Create a smart queue and display it in Memory"],
  ["p / e on a track", "Play audio or a catalog link / load credits and links"],
  ["PgUp / PgDn", "Move by a page"],
  ["r in Settings", "Reload the catalog"],
  ["c in Settings", "Connect a JSON catalog"],
  ["a in Library or Settings", "Add a track"],
  ["d in Settings", "Use the default catalog"],
  [
    "↑↓ / l / t / e in Providers",
    "Select, toggle, test or configure a provider",
  ],
  ["i in Local tracks", "Import a music folder"],
  ["m / c / u in Model", "Select metadata, CLAP or Music-CLAP"],
  ["d / e in Model", "Change search depth or edit audio runtime"],
  [
    "p / v / t in Model",
    "Download model weights, check model or download Russian weights",
  ],
  ["Tab / Shift+Tab in forms", "Switch fields"],
  ["Enter in forms", "Save"],
  ["Esc", "Close the current view or cancel a search"],
  ["?", "Show shortcuts"],
  ["q / Ctrl+C", "Quit"],
]

export const catalogSourceLabels = {
  argument: "--catalog",
  environment: "OBORO_LOOM_CATALOG",
  settings: "TUI settings",
  default: "Default path",
}
