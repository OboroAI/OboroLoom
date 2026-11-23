// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
export const failure = (code, message) =>
  Object.assign(new Error(message), { code })
export const clamp = (value, max = 1) => Math.min(max, Math.max(0, value))
