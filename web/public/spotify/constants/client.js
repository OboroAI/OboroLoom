// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
export const SDK_URL = 'https://sdk.scdn.co/spotify-player.js'

export const reconnectErrors = new Set([
  'spotify_reconnect_required',
  'spotify_not_connected',
  'spotify_missing_scopes',
  'missing_scopes',
])

export const tokenRefreshMarginMs = 60_000
export const deviceTimeoutMs = 30_000
export const playbackStartTimeoutMs = 20_000
export const playbackPollMs = 1000
export const seekGraceMs = 3000
export const sdkErrorEvents = [
  'initialization_error',
  'authentication_error',
  'account_error',
  'playback_error',
]
