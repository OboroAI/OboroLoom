import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function openListenDatabase(directory, filename, schema) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(directory, filename))
  try {
    db.exec('PRAGMA busy_timeout=5000')
    const version = db.prepare('PRAGMA user_version').get().user_version
    if (version > 1) throw Error('Scrobbling data belongs to a newer version')
    if (!version)
      db.exec('BEGIN IMMEDIATE; ' + schema + '; PRAGMA user_version=1; COMMIT;')
    return db
  } catch (error) {
    db.close()
    throw error
  }
}
