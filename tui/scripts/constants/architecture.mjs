export const SOURCE_ROOTS = ["src", "tui/src", "web"]
export const SOURCE_EXTENSIONS = [".mjs", ".js", ".ts", ".tsx"]

export const FORBIDDEN_DEPENDENCIES = [
  { from: "src/", to: "tui/" },
  { from: "src/", to: "web/" },
  { from: "tui/src/", to: "web/" },
  { from: "web/", to: "tui/" },
  { from: "web/public/", to: "src/" },
  { from: "web/public/", to: "web/server" },
  { from: "web/public/", to: "web/constants/" },
  { from: "tui/src/state/", to: "tui/src/components/" },
]

export const COMPONENT_IMPORTS = [
  "tui/src/components/",
  "tui/src/state/",
  "tui/src/constants/",
  "tui/src/format.ts",
  "tui/src/language.ts",
]
