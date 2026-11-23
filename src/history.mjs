import { randomUUID } from 'node:crypto'
import { RATING_VALUES } from './constants/history.mjs'
import { openHistory } from './history/database.mjs'
import { createIdentityResolver } from './history/identities.mjs'
import {
  excludedAliases,
  requestSnapshot,
  selectedRecording,
  trackSnapshot,
  trim,
  writeRating,
  writeSeen,
} from './history/records.mjs'
import { readStudioHistory, importStudioRecords } from './history/studio.mjs'
export { trackSnapshot } from './history/records.mjs'

export function createHistory({
  directory,
  owner = 'local',
  now = Date.now,
} = {}) {
  const access = async (write, operation) => {
    const db = openHistory(directory, owner)
    try {
      if (write) db.exec('BEGIN IMMEDIATE')
      const value = operation(db)
      if (write) db.exec('COMMIT')
      return value
    } finally {
      db.close()
    }
  }

  return {
    recordSearch({
      id = randomUUID(),
      request,
      results,
      feedbackVectors = {},
    }) {
      return access(true, db => {
        if (db.prepare('SELECT 1 FROM searches WHERE id=?').get(id)) return id
        const tracks = results.map(trackSnapshot),
          stamp = now(),
          resolve = createIdentityResolver(db)
        const bind = db.prepare(
          'INSERT OR IGNORE INTO search_recordings VALUES (?,?,?)',
        )
        for (const track of tracks) {
          const identity = resolve(track)
          bind.run(id, track.id, identity)
          writeSeen(db, identity, stamp, track)
        }
        const vectors =
          feedbackVectors instanceof Map
            ? Object.fromEntries(feedbackVectors)
            : feedbackVectors
        db.prepare('INSERT INTO searches VALUES (?,?,?,?,?)').run(
          id,
          stamp,
          JSON.stringify(requestSnapshot(request)),
          JSON.stringify(tracks),
          JSON.stringify(vectors),
        )
        trim(db)
        return id
      })
    },
    list: () =>
      access(false, db =>
        db
          .prepare(
            'SELECT id,created,request,results FROM searches ORDER BY created DESC,rowid DESC',
          )
          .all()
          .map(row => ({
            id: row.id,
            createdAt: row.created,
            request: JSON.parse(row.request),
            results: JSON.parse(row.results),
          })),
      ),
    rate({ searchId, trackId, rating }) {
      if (!RATING_VALUES.has(rating)) throw new TypeError('Unknown rating')
      return access(true, db => {
        const item = selectedRecording(db, searchId, trackId)
        writeRating(db, item.identity, {
          ...item,
          stamp: now(),
          rating,
          searchId,
        })
        trim(db)
        return { rating, searchId, trackId }
      })
    },
    removeRating: ({ searchId, trackId }) =>
      access(true, db => {
        const { identity } = selectedRecording(db, searchId, trackId)
        if (
          db.prepare('DELETE FROM ratings WHERE identity=?').run(identity)
            .changes
        ) {
          db.prepare('INSERT OR REPLACE INTO rating_removals VALUES (?,?)').run(
            identity,
            now(),
          )
        }
        return { searchId, trackId }
      }),
    likes: () =>
      access(false, db =>
        db
          .prepare(
            "SELECT * FROM ratings WHERE rating='like' ORDER BY stamp DESC,rowid DESC",
          )
          .all()
          .map(row => ({
            searchId: row.search_id,
            trackId: row.track_id,
            request: JSON.parse(row.request),
            track: JSON.parse(row.track),
            rating: 'like',
            ratedAt: row.stamp,
          })),
      ),
    exclusions: (options = {}) =>
      access(false, db => excludedAliases(db, options, now())),
    feedback: model =>
      access(false, db =>
        db
          .prepare(
            "SELECT track,embeddings FROM ratings WHERE rating='like' ORDER BY stamp DESC,rowid DESC LIMIT 20",
          )
          .all()
          .reverse()
          .map(row => {
            const all = JSON.parse(row.embeddings)
            const embeddings =
              model && model !== 'hybrid'
                ? all[model]
                  ? { [model]: all[model] }
                  : {}
                : all
            return { ...JSON.parse(row.track), rating: 'like', embeddings }
          }),
      ),
    async importStudio(path) {
      const source = await readStudioHistory(path)
      return access(true, db => importStudioRecords(db, source))
    },
  }
}
