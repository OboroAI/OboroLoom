import { createHash } from 'node:crypto'
import { HISTORY_SCHEMA_VERSION } from '../constants/history.mjs'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createIdentityResolver, indexLegacyRows } from './identities.mjs'

export function ownerDirectory(directory, owner) {
  return join(
    resolve(directory),
    createHash('sha256').update(owner).digest('hex'),
  )
}

function indexSavedSearches(db) {
  const resolve = createIdentityResolver(db)
  const bind = db.prepare(
    'INSERT OR IGNORE INTO search_recordings VALUES (?,?,?)',
  )
  const retained = db.prepare(
    'SELECT identity FROM ratings WHERE search_id=? AND track_id=?',
  )
  for (const search of db
    .prepare('SELECT id,results FROM searches ORDER BY created,rowid')
    .all()) {
    for (const track of JSON.parse(search.results)) {
      const identity =
        retained.get(search.id, track.id)?.identity ?? resolve(track)
      bind.run(search.id, track.id, identity)
    }
  }
}

function migrate(db) {
  db.exec('BEGIN IMMEDIATE')
  const version = db.prepare('PRAGMA user_version').get().user_version
  if (version === 0)
    db.exec(`
    CREATE TABLE searches(id TEXT PRIMARY KEY, created INTEGER, request TEXT, results TEXT, vectors TEXT);
    CREATE TABLE seen(identity TEXT PRIMARY KEY, stamp INTEGER, track TEXT);
    CREATE TABLE ratings(identity TEXT PRIMARY KEY, stamp INTEGER, rating TEXT, search_id TEXT,
      track_id TEXT, request TEXT, track TEXT, embeddings TEXT);`)
  if (version < 2) {
    db.exec(`
      CREATE TABLE recording_aliases(alias TEXT NOT NULL,identity TEXT NOT NULL,PRIMARY KEY(alias,identity));
      CREATE INDEX aliases_by_identity ON recording_aliases(identity);
      CREATE TABLE rating_removals(identity TEXT PRIMARY KEY, stamp INTEGER);
      CREATE TABLE studio_imports(digest TEXT PRIMARY KEY);
      CREATE INDEX rated_by_search ON ratings(search_id,track_id);
      CREATE INDEX rated_by_date ON ratings(rating,stamp DESC);`)
  }
  if (version < 3) {
    db.exec(`CREATE TABLE search_recordings(search_id TEXT NOT NULL,track_id TEXT NOT NULL,identity TEXT NOT NULL,PRIMARY KEY(search_id,track_id));
      CREATE INDEX shown_identity ON search_recordings(identity);
      PRAGMA user_version=3;`)
    if (version === 1) indexLegacyRows(db)
    if (version > 0) indexSavedSearches(db)
  }
  db.exec('COMMIT')
}

export function openHistory(directory, owner) {
  const root = ownerDirectory(
    directory ?? join(homedir(), '.oboro-loom', 'history'),
    owner,
  )
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(root, 'history.sqlite'))
  try {
    db.exec('PRAGMA busy_timeout=5000')
    const version = db.prepare('PRAGMA user_version').get().user_version
    if (version > HISTORY_SCHEMA_VERSION)
      throw new Error('History belongs to a newer version of Oboro Loom')
    if (version < HISTORY_SCHEMA_VERSION) migrate(db)
    return db
  } catch (error) {
    db.close()
    throw error
  }
}
