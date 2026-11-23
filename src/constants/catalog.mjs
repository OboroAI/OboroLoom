export const CATALOG_LIMIT = 48
export const CANONICAL_CANDIDATES = Symbol('canonical candidates')
export const LOCAL_TRACKS_STATUS = Object.freeze({
  id: 'local',
  name: 'Local tracks',
  enabled: true,
})

export const LISTENBRAINZ_ORIGIN = 'https://api.listenbrainz.org'
export const MUSICBRAINZ_RECORDING_URL = 'https://musicbrainz.org/recording/'
export const LISTENBRAINZ_TIMEOUT_MS = 12000
export const LISTENBRAINZ_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
export const LISTENBRAINZ_MAX_CANDIDATES = 96
export const LISTENBRAINZ_METADATA_BATCH = 50
export const LISTENBRAINZ_GENRES = [
  'trip hop',
  'hip hop',
  'drum and bass',
  'deep house',
  'progressive house',
  'post rock',
  'alternative rock',
  'synth pop',
  'electronic',
  'electronica',
  'techno',
  'ambient',
  'house',
  'jazz',
  'rock',
  'metal',
  'classical',
  'piano',
  'drone',
  'dub',
  'funk',
  'soul',
  'pop',
  'folk',
  'trance',
  'downtempo',
  'experimental',
  'acoustic',
  'breakbeat',
  'reggae',
  'indie',
  'blues',
  'disco',
  'punk',
  'country',
  'soundtrack',
]
