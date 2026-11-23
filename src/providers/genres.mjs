import { LISTENBRAINZ_GENRES } from '../constants/catalog.mjs'
import { normalizedName } from '../text.mjs'

const text = value =>
  String(value || '')
    .trim()
    .slice(0, 300)

export function discoveryGenreTerms(profile, query = '') {
  const values = Array.isArray(profile) ? profile : profile?.genres || []
  const genres = values
    .filter(
      value =>
        value &&
        text(value.genre) &&
        (!('score' in value) || Number.isFinite(value.score)),
    )
    .sort((a, b) => Number(b.score || 0) - Number(a.score || 0))
    .map(value => text(value.genre).toLowerCase())

  const normalized = ` ${text(query)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')} `
  const matches = LISTENBRAINZ_GENRES.filter(genre =>
    normalized.includes(` ${genre} `),
  )
  const explicit = matches.filter(
    genre => !matches.some(other => other !== genre && other.includes(genre)),
  )

  const seen = new Set()

  return [...explicit, ...genres]
    .filter(genre => {
      const key = normalizedName(text(genre))
      if (!key || key === 'music' || seen.has(key)) return false
      seen.add(key)

      return true
    })
    .slice(0, 2)
}
