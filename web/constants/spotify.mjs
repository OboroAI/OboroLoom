// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
export const API = '/api/discovery/spotify'
export const COOKIE = '__Host-oboro-spotify-browser'
export const SCOPES =
  'streaming user-read-email user-read-private user-modify-playback-state'
export const SPOTIFY_METHODS = {
  '/status': 'GET',
  '/authorize': 'POST',
  '/token': 'POST',
  '/play': 'POST',
  '/disconnect': 'DELETE',
}

export const SPOTIFY_LIMITS = {
  accessTokens: 1000,
  pendingAuthorizations: 1000,
  rateKeys: 2000,
  requests: 60,
  refreshMarginMs: 45_000,
  rateWindowMs: 60_000,
  authorizationMs: 600_000,
}
