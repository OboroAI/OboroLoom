const text = (value) => String(value || '').trim().slice(0, 300)
const key = (value) => text(value).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const GENRES = ['trip hop', 'hip hop', 'drum and bass', 'deep house', 'progressive house', 'post rock', 'alternative rock', 'synth pop', 'electronic', 'electronica', 'techno', 'ambient', 'house', 'jazz', 'rock', 'metal', 'classical', 'piano', 'drone', 'dub', 'funk', 'soul', 'pop', 'folk', 'trance', 'downtempo', 'experimental', 'acoustic', 'breakbeat', 'reggae', 'indie', 'blues', 'disco', 'punk', 'country', 'soundtrack']

export function discoveryGenreTerms(profile, query = '') {
  const values = Array.isArray(profile) ? profile : profile?.genres || []
  const genres = values.filter((value) => value && text(value.genre) && (!('score' in value) || Number.isFinite(value.score)))
    .slice().sort((a, b) => Number(b.score || 0) - Number(a.score || 0)).map((value) => text(value.genre).toLowerCase())
  const normalized = ` ${text(query).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `
  const explicit = GENRES.filter((genre) => normalized.includes(` ${genre} `))
    .filter(genre => !GENRES.some(other => other !== genre && other.includes(genre) && normalized.includes(` ${other} `)))
  const seen = new Set()
  return [...explicit, ...genres].filter((genre) => {
    const identity = key(genre)
    if (!identity || identity === 'music' || seen.has(identity)) return false
    seen.add(identity)
    return true
  }).slice(0, 2)
}
