import { normalizedName, foldText } from '../text.mjs'

export const words = value =>
  foldText(String(value ?? '')).match(/[\p{L}\p{N}]+/gu) ?? []
export const searchText = value => words(value).join(' ')

export function metadataFields(track) {
  return Object.fromEntries(
    ['title', 'artist', 'album', 'genre'].map(key => [
      key,
      searchText(track[key]),
    ]),
  )
}

function textScore(field, query, terms) {
  if (!field) return 0
  const compact = normalizedName(field)
  if (field === query || compact === normalizedName(query)) return 8
  if (field.startsWith(query)) return 5
  const tokens = field.split(' ')
  return (
    (2 *
      terms.filter(term => tokens.some(token => token.startsWith(term)))
        .length) /
    terms.length
  )
}

export function libraryScore({ track, fields }, query, terms) {
  if (!terms.length) return 1
  if (
    [track.recordingMbid, ...(track.artistMbids || [])].some(
      id => id?.toLowerCase() === query,
    )
  )
    return 100
  const search = searchText(query)
  return Math.max(
    textScore(fields.title, search, terms) * 4,
    textScore(fields.artist, search, terms) * 3,
    textScore(fields.album, search, terms),
    textScore(fields.genre, search, terms),
  )
}

function addGroup(groups, { track, fields }, { kind, query, terms }) {
  const title = track[kind]
  if (!title) return
  const artist =
    kind === 'album' ? track.albumArtist || track.artist : track.artist
  const id = JSON.stringify(
    kind === 'album' ? [normalizedName(artist), fields.album] : [fields.artist],
  )
  const existing = groups.get(id)
  if (existing) {
    existing.item.count++
    return
  }

  const mbids = kind === 'artist' ? track.artistMbids : [track.releaseMbid]
  const mbidMatch = mbids?.some(
    id => id && id.toLowerCase() === query.toLowerCase(),
  )
  const score = mbidMatch
    ? 100
    : terms.length
      ? textScore(fields[kind], searchText(query), terms)
      : 1
  if (score) groups.set(id, { item: { id, title, artist, count: 1 }, score })
}

export function browseLibrary(
  records,
  { query = '', kind = 'track', limit = 100, signal } = {},
) {
  if (!['track', 'album', 'artist'].includes(kind))
    throw new TypeError('Unknown library search category')
  const terms = [...new Set(words(query))]
  const matches = []
  const groups = new Map()
  for (const record of records) {
    signal?.throwIfAborted()
    const { track } = record
    if (kind === 'track') {
      const score = libraryScore(record, query.toLowerCase(), terms)
      matches.push({
        item: {
          ...track,
          hasAudio: Boolean(record.file),
          canPreview: Boolean(record.file),
        },
        score,
      })
      continue
    }
    addGroup(groups, record, { kind, terms, query })
  }
  matches.push(...groups.values())
  if (terms.length) matches.sort((a, b) => b.score - a.score)
  return matches.slice(0, limit).map(row => row.item)
}
