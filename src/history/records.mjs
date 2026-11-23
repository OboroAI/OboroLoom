import {
  HISTORY_LIMITS,
  REQUEST_FIELDS,
  TRACK_FIELDS,
} from '../constants/history.mjs'
import { createIdentityResolver } from './identities.mjs'

const pick = (value, fields) =>
  Object.fromEntries(
    fields
      .filter(key => value?.[key] !== undefined)
      .map(key => [key, value[key]]),
  )
export const trackSnapshot = track => pick(track, TRACK_FIELDS)
export const requestSnapshot = input => pick(input, REQUEST_FIELDS)

export function writeSeen(db, identity, stamp, track) {
  db.prepare(`INSERT INTO seen VALUES (?,?,?) ON CONFLICT(identity) DO UPDATE SET
      stamp=excluded.stamp, track=excluded.track WHERE COALESCE(excluded.stamp,-1)>=COALESCE(seen.stamp,-1)`).run(
    identity,
    stamp,
    JSON.stringify(track),
  )
}

export function writeRating(
  db,
  identity,
  { stamp, rating, searchId, track, request, embeddings },
  historical = false,
) {
  if (historical) {
    const old = db
      .prepare('SELECT stamp FROM ratings WHERE identity=?')
      .get(identity)
    const removed = db
      .prepare('SELECT stamp FROM rating_removals WHERE identity=?')
      .get(identity)
    if (
      (old && (old.stamp ?? -1) >= (stamp ?? -1)) ||
      (removed && removed.stamp >= (stamp ?? -1))
    )
      return false
  }
  db.prepare('DELETE FROM rating_removals WHERE identity=?').run(identity)
  db.prepare('INSERT OR REPLACE INTO ratings VALUES (?,?,?,?,?,?,?,?)').run(
    identity,
    stamp,
    rating,
    searchId,
    track.id,
    request,
    JSON.stringify(track),
    JSON.stringify(embeddings ?? {}),
  )
  return true
}

export function trim(db) {
  for (const [table, date, limit] of [
    ['searches', 'created', HISTORY_LIMITS.searches],
    ['seen', 'stamp', HISTORY_LIMITS.seen],
    ['ratings', 'stamp', HISTORY_LIMITS.ratings],
    ['rating_removals', 'stamp', HISTORY_LIMITS.ratings],
  ]) {
    db.prepare(
      `DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} ORDER BY ${date} DESC,rowid DESC LIMIT -1 OFFSET ?)`,
    ).run(limit)
  }
  db.exec(`DELETE FROM search_recordings WHERE search_id NOT IN (SELECT id FROM searches);
    DELETE FROM recording_aliases WHERE identity NOT IN
    (SELECT identity FROM seen UNION SELECT identity FROM ratings UNION SELECT identity FROM rating_removals UNION SELECT identity FROM search_recordings)`)
}

export function selectedRecording(db, searchId, trackId) {
  const hit = db
    .prepare('SELECT request,results,vectors FROM searches WHERE id=?')
    .get(searchId)
  const track = hit && JSON.parse(hit.results).find(item => item.id === trackId)
  if (track) {
    const binding = db
      .prepare(
        'SELECT identity FROM search_recordings WHERE search_id=? AND track_id=?',
      )
      .get(searchId, trackId)
    const identity = binding?.identity ?? createIdentityResolver(db)(track)
    if (!binding)
      db.prepare('INSERT INTO search_recordings VALUES (?,?,?)').run(
        searchId,
        trackId,
        identity,
      )
    return {
      track,
      identity,
      request: hit.request,
      embeddings: JSON.parse(hit.vectors)[trackId],
    }
  }

  const row = db
    .prepare(
      'SELECT identity,request,track,embeddings FROM ratings WHERE search_id=? AND track_id=?',
    )
    .get(searchId, trackId)
  if (row)
    return {
      identity: row.identity,
      track: JSON.parse(row.track),
      request: row.request,
      embeddings: JSON.parse(row.embeddings),
    }
  throw Object.assign(
    new Error('This recording was not shown in that search'),
    { status: 404 },
  )
}

export function excludedAliases(
  db,
  { hideSeen = false, hideKnown = false },
  now,
) {
  const cutoff = now - HISTORY_LIMITS.seenDays * 86400000
  // Shared aliases of incompatible recordings cannot hide both versions.
  return db
    .prepare(`WITH excluded AS (
    SELECT identity FROM ratings WHERE rating='dislike' OR (rating='known' AND ?=1)
    UNION SELECT identity FROM seen WHERE ?=1 AND stamp>=?
  ) SELECT alias FROM recording_aliases
    WHERE alias NOT LIKE 'studio:%'
    GROUP BY alias HAVING COUNT(*)=1 AND MAX(identity) IN (SELECT identity FROM excluded)
    ORDER BY CASE WHEN alias LIKE 'id:%' THEN 0 WHEN alias LIKE 'mbid:%' THEN 1 ELSE 2 END, alias`)
    .all(Number(hideKnown), Number(hideSeen), cutoff)
    .map(row => row.alias)
}
