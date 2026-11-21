// Budgets count recordings.
export const SEARCH_DEPTHS = Object.freeze({
  fast: { candidates: 72, analyze: 24, results: 12 },
  balanced: { candidates: 200, analyze: 64, results: 24 },
  deep: { candidates: 400, analyze: 120, results: 36 },
})

export const WORKER_MODELS = ['clap', 'music-clap', 'mert', 'mert-mixed', 'muq', 'hybrid']
export const PROFILE_GENRES = [
  'ambient', 'downtempo', 'trip hop', 'house', 'techno', 'drum and bass', 'trance', 'electronic',
  'jazz', 'classical', 'piano', 'rock', 'progressive rock', 'metal', 'progressive metal', 'pop',
  'hip hop', 'R&B', 'soul', 'funk', 'folk', 'acoustic', 'reggae',
]

export const SEARCH_RESULT_FIELDS = [
  'id', 'title', 'artist', 'album', 'albumArtist', 'genre', 'duration', 'mood', 'bpm', 'year',
  'recordingMbid', 'artistMbids', 'isrc', 'isrcs', 'releaseMbid', 'candidateSources', 'catalogRanks', 'catalogScore',
  'provider', 'url', 'hasAudio', 'canPreview', 'audioSource', 'audioSourceId', 'license', 'licenseUrl', 'attribution',
  'sourceUrl', 'listenUrl', 'coverUrl', 'remoteId', 'providerTrackId', 'deezerId', 'navidromeId',
  'playbackAllowed', 'analysisAllowed', 'links', 'spotifyUrl', 'spotifyUri',
]
