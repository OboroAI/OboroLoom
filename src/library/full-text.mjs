import { DatabaseSync } from 'node:sqlite'
import { normalizedName } from '../text.mjs'
import { words } from './browse.mjs'

// The application owns an immutable catalog snapshot. Replacing it also replaces this derived in-memory index.
export function createFullText(records) {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE VIRTUAL TABLE library USING fts5(id UNINDEXED, title, artist, album, genre, ids,
    tokenize='unicode61 remove_diacritics 2', prefix='2 3 4')`)
  db.exec('BEGIN')
  const add = db.prepare('INSERT INTO library VALUES(?,?,?,?,?,?)')
  for (const { track, fields } of records.values()) {
    const field = key => fields[key] + ' ' + normalizedName(fields[key])
    add.run(
      track.id,
      field('title'),
      field('artist'),
      field('album'),
      fields.genre,
      [track.recordingMbid, track.releaseMbid, ...(track.artistMbids || [])]
        .filter(Boolean)
        .join(' '),
    )
  }
  db.exec('COMMIT')
  const find = db.prepare(
    'SELECT id FROM library WHERE library MATCH ? ORDER BY bm25(library,0,4,3,1,1,8)',
  )
  return (query, kind) => {
    const tokens = [...new Set(words(query))]
    if (!tokens.length) return []
    const pattern = tokens.map(token => '"' + token + '"*').join(' AND ')
    const field =
      kind === 'album' || kind === 'artist'
        ? `{${kind} ids}: (${pattern})`
        : pattern
    return find.all(field).map(row => records.get(row.id))
  }
}
