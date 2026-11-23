import { randomUUID } from 'node:crypto'
import { recordingExclusionKeys } from '../providers/recording-identity.mjs'

function compatible(keys, incoming) {
  const stored = keys.find(key => key.startsWith('mbid:'))
  const supplied = incoming.find(key => key.startsWith('mbid:'))
  if (stored && supplied) return stored === supplied
  const codes = keys.filter(key => key.startsWith('isrc:'))
  const others = incoming.filter(key => key.startsWith('isrc:'))
  return (
    !codes.length || !others.length || codes.some(key => others.includes(key))
  )
}

function mergeRows(db, from, into) {
  for (const table of ['seen', 'ratings', 'rating_removals']) {
    const existing = db
      .prepare(`SELECT stamp FROM ${table} WHERE identity=?`)
      .get(into)
    const moving = db
      .prepare(`SELECT stamp FROM ${table} WHERE identity=?`)
      .get(from)
    if (!moving) continue
    if (existing && (moving.stamp ?? -1) <= (existing.stamp ?? -1)) {
      db.prepare(`DELETE FROM ${table} WHERE identity=?`).run(from)
    } else {
      db.prepare(`DELETE FROM ${table} WHERE identity=?`).run(into)
      db.prepare(`UPDATE ${table} SET identity=? WHERE identity=?`).run(
        into,
        from,
      )
    }
  }
  db.prepare(
    'INSERT OR IGNORE INTO recording_aliases SELECT alias,? FROM recording_aliases WHERE identity=?',
  ).run(into, from)
  db.prepare('DELETE FROM recording_aliases WHERE identity=?').run(from)
  db.prepare('UPDATE search_recordings SET identity=? WHERE identity=?').run(
    into,
    from,
  )
  db.prepare(
    'DELETE FROM ratings WHERE identity=? AND COALESCE(stamp,-1) <= (SELECT stamp FROM rating_removals WHERE identity=?)',
  ).run(into, into)
}

const recordingKey = key => key.startsWith('mbid:') || key.startsWith('isrc:')

function compatibleMatches(candidates, incoming) {
  const compatibleIds = [...candidates].filter(([, keys]) =>
    compatible(keys, incoming),
  )
  // Reused scoped IDs and ISRCs may refer to different versions. Weak data cannot merge them.
  const conflict = compatibleIds.some(([, left]) =>
    compatibleIds.some(([, right]) => !compatible(left, right)),
  )
  if (!conflict) return compatibleIds
  const scoped = incoming.filter(key => key.startsWith('id:'))
  const direct = compatibleIds.filter(([, keys]) =>
    scoped.some(key => keys.includes(key)),
  )
  if (direct.length === 1) return direct
  const supplied = incoming.filter(recordingKey)
  const exact = direct.filter(([, keys]) => {
    const stored = keys.filter(recordingKey)
    return (
      stored.length === supplied.length &&
      stored.every(key => supplied.includes(key))
    )
  })

  return exact.length
    ? exact
    : direct.filter(([, keys]) => !keys.some(recordingKey))
}

export function createIdentityResolver(db) {
  const lookup = db.prepare(
    'SELECT identity FROM recording_aliases WHERE alias=?',
  )
  const all = db.prepare('SELECT alias FROM recording_aliases WHERE identity=?')
  const put = db.prepare(
    'INSERT OR IGNORE INTO recording_aliases(alias,identity) VALUES (?,?)',
  )
  return (track, extra = []) => {
    const incoming = [...recordingExclusionKeys(track), ...extra]
    const candidates = new Map()
    for (const key of incoming) {
      for (const { identity } of lookup.all(key)) {
        if (!candidates.has(identity))
          candidates.set(
            identity,
            all.all(identity).map(row => row.alias),
          )
      }
    }
    const eligible = compatibleMatches(candidates, incoming)
    const identity = eligible[0]?.[0] || randomUUID()
    for (const [other] of eligible.slice(1)) mergeRows(db, other, identity)
    for (const alias of incoming) put.run(alias, identity)
    return identity
  }
}

export function indexLegacyRows(db) {
  const put = db.prepare('INSERT OR IGNORE INTO recording_aliases VALUES (?,?)')
  const snapshots = []
  for (const table of ['ratings', 'seen']) {
    for (const { identity, track } of db
      .prepare(`SELECT identity,track FROM ${table}`)
      .iterate()) {
      const saved = JSON.parse(track)
      snapshots.push(saved)
      for (const key of recordingExclusionKeys(saved)) put.run(key, identity)
    }
  }

  const resolve = createIdentityResolver(db)
  for (const track of snapshots) resolve(track)
}
