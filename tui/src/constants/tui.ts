import type { ShortcutGroup } from "../types/tui"

export const colors = {
  background: "#211E2A",
  surface: "#292534",
  panel: "#352F42",
  border: "#51485F",
  text: "#EDE8F5",
  muted: "#A9A1B8",
  accent: "#CDBBFF",
  hover: "#473C59",
  accentHover: "#E0D3FF",
  fieldFocus: "#3C314E",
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
  "Models & Modes",
  "Providers",
  "Settings",
] as const

export const historyLimit = 10
export const scrollStep = 3

export const memoryCards = [
  {
    id: "searches",
    title: "Saved searches",
    shortTitle: "Searches",
    empty: "Run a search in Discovery.",
  },
  {
    id: "likes",
    title: "Liked tracks",
    shortTitle: "Likes",
    empty: "Select Like on a search result.",
  },
] as const

export const layout = {
  minWidth: 22,
  minHeight: 8,

  trackDetailsWidth: 92,
  trackDetailsHeight: 13,
  trackSidebarMinWidth: 34,
  trackSidebarMaxWidth: 50,
  trackArtistWidth: 32,
  trackDurationWidth: 53,

  searchCardWidth: 38,
  searchCardHeight: 14,
  searchRoomyHeight: 24,
  searchHeaderWidth: 66,
  searchCompactWidth: 30,
  libraryActionsWidth: 42,
  reloadLabelWidth: 34,
  memoryLabelWidth: 25,
  providerMinCardWidth: 50,
  providerGridGap: 2,
  providerDescriptionGap: 1,
  providerActionRowGap: 1,
  providerModalBackgroundOpacity: 0.4,
  providerActionLabelWidth: 34,
  providerSetupWidth: 68,
  providerRoomyWidth: 42,
  providerRoomyHeight: 18,
  providerDialogPaddingHeight: 12,
  providerStackedFormHeight: 25,
  providerSetupHintRows: 3,
  shortcutKeyWidth: 17,

  infoPaddingHeight: 11,
}

export const shortcutGroups: ShortcutGroup[] = [
  {
    title: "Menu & tabs",
    items: [
      ["[", "Toggle navigation"],
      ["↑↓ / ←→ / Enter", "Select, switch group or open a section"],
      ["1–6", "Open a tab"],
      ["Tab / Shift+Tab", "Switch tabs"],
      ["← / →", "Switch tabs outside text fields"],
    ],
  },
  {
    title: "Lists",
    items: [
      ["/", "Focus search"],
      ["Enter", "Search or open track details"],
      ["↑↓ / j / k", "Select a track"],
      ["PgUp / PgDn", "Move by a page"],
      ["p / e", "On a track: play, link or credits"],
    ],
  },
  {
    title: "Discovery",
    items: [
      ["o", "Reference, fragment, description, filters"],
      ["x / r", "Cancel a search or reset results"],
      ["l / d / n", "Like, dislike or mark as known"],
    ],
  },
  {
    title: "Library",
    items: [
      ["s / f", "Similar recordings or a fragment"],
      ["g / i / b", "Category, import music, build index"],
      ["y", "Smart queue, shown in Memory"],
      ["a", "Add a track"],
      ["i", "Import a music folder (Local tracks)"],
    ],
  },
  {
    title: "Memory",
    items: [
      ["↑↓ / Enter", "Select a saved search, replay its settings"],
      ["o / p / d", "Edit, play a favorite, remove rating"],
      ["y", "Play tracks in the smart queue"],
    ],
  },
  {
    title: "Providers",
    items: [["↑↓ / l / t / e", "Select, toggle, test or configure"]],
  },
  {
    title: "Settings",
    items: [
      ["r", "Reload the catalog"],
      ["c", "Connect a JSON catalog"],
      ["d", "Use the default catalog"],
      ["a", "Add a track"],
    ],
  },
  {
    title: "General",
    items: [
      ["Tab / Shift+Tab", "Switch fields in forms"],
      ["← / →", "Cycle a select field"],
      ["Enter", "Save in forms"],
      ["Esc", "Close a view or cancel a search"],
      ["?", "Show this help"],
      ["q / Ctrl+C", "Quit"],
    ],
  },
]

export const catalogSourceLabels = {
  argument: "--catalog",
  environment: "OBORO_LOOM_CATALOG",
  settings: "TUI settings",
  default: "Default path",
}
