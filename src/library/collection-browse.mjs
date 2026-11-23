import { interleave } from '../providers/candidates.mjs'
import { libraryScore, metadataFields, words } from './browse.mjs'

function browseScore(track, kind, query, terms) {
  if (track.releaseMbid?.toLowerCase() === query && kind === 'album') return 100
  return libraryScore({ track, fields: metadataFields(track) }, query, terms)
}

export async function browseCollection(local, remote, options) {
  const entries = local.browse(options)
  if (!remote) return entries

  let serverRows
  try {
    serverRows = await remote.browse(options)
  } catch (error) {
    options.signal?.throwIfAborted()
    if (!entries.length) throw error
    return entries
  }

  const merged = interleave([entries, serverRows])
  const query = String(options.query || '')
    .trim()
    .toLowerCase()
  if (!query) return merged.slice(0, options.limit)

  const terms = words(query)
  return merged
    .map(track => ({
      track,
      score: browseScore(track, options.kind, query, terms),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit)
    .map(item => item.track)
}
