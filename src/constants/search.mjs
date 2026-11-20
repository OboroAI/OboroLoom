// Budgets count recordings.
export const SEARCH_DEPTHS = Object.freeze({
  fast: { candidates: 72, analyze: 24, results: 12 },
  balanced: { candidates: 200, analyze: 64, results: 24 },
  deep: { candidates: 400, analyze: 120, results: 36 },
})

export const WORKER_MODELS = ['clap', 'music-clap']
export const PROFILE_GENRES = [
  'ambient', 'downtempo', 'trip hop', 'house', 'techno', 'drum and bass', 'trance', 'electronic',
  'jazz', 'classical', 'piano', 'rock', 'progressive rock', 'metal', 'progressive metal', 'pop',
  'hip hop', 'R&B', 'soul', 'funk', 'folk', 'acoustic', 'reggae',
]
