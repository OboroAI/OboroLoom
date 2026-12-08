import { BorderChars } from "@opentui/core"

// Each stroke occupies the edge of its cell that touches the filled surface.
// Terminal cells are taller than they are wide, so the side strokes use a larger fraction.
export const surfaceBorder = {
  topLeft: {
    ...BorderChars.single,
    topLeft: " ",
    horizontal: "▁",
    vertical: "🮈",
  },
  bottomRight: {
    ...BorderChars.single,
    bottomRight: " ",
    horizontal: "▔",
    vertical: "▍",
  },
}
