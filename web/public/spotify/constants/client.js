// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
export const SDK_URL = 'https://sdk.scdn.co/spotify-player.js'

export const reconnectErrors = new Set([
  'spotify_reconnect_required',
  'spotify_not_connected',
  'spotify_missing_scopes',
  'missing_scopes',
])
export const failure = (code, message) => Object.assign(new Error(message), { code })
export const clamp = (value, max = 1) => Math.min(max, Math.max(0, value))
