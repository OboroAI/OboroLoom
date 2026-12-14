import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { cosine } from '../ranking.mjs'
import {
  checkAnalyzer,
  embedAudio,
  embeddingVersion,
  modelVersion,
} from '../search/analysis.mjs'
import { createEmbeddingCache } from '../search/embedding-cache.mjs'

const SQLITE_CANTOPEN = 14

function connect(directory, readOnly) {
  const path = join(directory, 'vectors-v1.sqlite')
  if (!readOnly) {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    return openIndex(path, 'write')
  }
  if (!existsSync(path)) return
  try {
    return openIndex(path, 'read')
  } catch (error) {
    if (
      process.platform !== 'darwin' ||
      !process.versions.bun ||
      error.errcode !== SQLITE_CANTOPEN
    )
      throw error
    // On macOS, Bun's SQLite may need to recreate WAL sidecars after the
    // last writer exits. mode=rw requires an existing file. Keep SQL read-only.
    return openIndex(`${pathToFileURL(path).href}?mode=rw`, 'query-only')
  }
}

function openIndex(path, mode) {
  const db = new DatabaseSync(path, { readOnly: mode === 'read' })
  try {
    if (mode === 'query-only') db.exec('PRAGMA query_only=ON')
    if (mode === 'write') db.exec('PRAGMA journal_mode=WAL')
    const { user_version: version } = db.prepare('PRAGMA user_version').get()
    if (version !== 0 && version !== 1)
      throw new Error(
        'Unsupported vector index version. Rebuild the index in a new directory.',
      )
    if (version === 0 && mode === 'write')
      db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS vectors (model TEXT, id TEXT, version TEXT, stamp TEXT, embedding BLOB, PRIMARY KEY(model,id));
      PRAGMA user_version=1; COMMIT;`)
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

async function indexTrack(
  { model, tracks, analyzer, signal, cache, version },
  id,
  previous,
) {
  const stamp = await tracks.fingerprint(id, { signal })
  if (
    version &&
    stamp &&
    stamp === previous?.stamp &&
    version === previous.version
  )
    return
  const bytes = await tracks.readAudio(await tracks.get(id, { signal }), {
    signal,
  })

  const value = await embedAudio(analyzer, bytes, model, signal, {
    cache,
    version,
  })
  if ((await tracks.fingerprint(id, { signal })) !== stamp)
    throw new Error('Audio file changed during indexing')
  return [
    model,
    id,
    embeddingVersion(value),
    stamp,
    Buffer.from(Float32Array.from(value.embedding).buffer),
  ]
}

export async function buildVectorIndex({
  directory,
  cacheDirectory,
  tracks,
  analyzer,
  model = 'clap',
  signal,
  onProgress,
}) {
  if (!tracks?.audioIds || !analyzer)
    throw new TypeError('Indexing needs a local audio library and an analyzer')
  const spec = await checkAnalyzer(analyzer, {
    model,
    signal,
    needsDecoder: true,
  })

  const cache = createEmbeddingCache({ directory: cacheDirectory })
  const context = {
    model,
    tracks,
    analyzer,
    signal,
    cache,
    version: modelVersion(spec),
  }

  const ids = new Set(tracks.audioIds())
  const summary = {
    indexed: 0,
    total: ids.size,
    failed: 0,
    unchanged: 0,
    warnings: [],
  }

  const db = connect(directory, false)
  try {
    db.exec('BEGIN IMMEDIATE')
    const stored = new Map(
      db
        .prepare('SELECT id,version,stamp FROM vectors WHERE model=?')
        .all(model)
        .map(row => [row.id, row]),
    )
    const remove = db.prepare('DELETE FROM vectors WHERE model=? AND id=?')
    const upsert = db.prepare(
      'INSERT OR REPLACE INTO vectors VALUES(?,?,?,?,?)',
    )
    for (const id of stored.keys()) if (!ids.has(id)) remove.run(model, id)
    let completed = 0
    for (const id of ids) {
      signal?.throwIfAborted()
      onProgress?.({
        stage: 'analysis',
        completed,
        total: ids.size,
        message: `Indexing ${id}`,
      })
      try {
        const row = await indexTrack(context, id, stored.get(id))
        if (row) upsert.run(...row)
        else summary.unchanged++
        summary.indexed++
      } catch (error) {
        signal?.throwIfAborted()
        remove.run(model, id)
        summary.failed++
        if (summary.warnings.length < 20)
          summary.warnings.push(`${id}: ${error.message}`)
      }
      completed++
    }
    signal?.throwIfAborted()
    db.exec('COMMIT')
    onProgress?.({
      stage: 'analysis',
      completed,
      total: ids.size,
      message: 'Index updated',
    })
    return summary
  } finally {
    db.close()
  }
}

export function createVectorIndex(directory) {
  async function entries(tracks, model, { signal, version } = {}) {
    const db = connect(directory, true)
    if (!db) return []
    const current = []
    try {
      const where = version ? 'model=? AND version=?' : 'model=?'
      const rows = db
        .prepare(`SELECT * FROM vectors WHERE ${where}`)
        .all(...(version ? [model, version] : [model]))
      for (let start = 0; start < rows.length; start += 32) {
        signal?.throwIfAborted()
        const batch = rows.slice(start, start + 32)
        const valid = await Promise.all(
          batch.map(async row => {
            if (
              (await tracks
                .fingerprint(row.id, { signal })
                .catch(() => null)) !== row.stamp
            )
              return
            const bytes = Uint8Array.from(row.embedding)
            if (bytes.length % 4) return
            return {
              id: row.id,
              version: row.version,
              embedding: Array.from(new Float32Array(bytes.buffer)),
            }
          }),
        )
        current.push(...valid.filter(Boolean))
      }
      signal?.throwIfAborted()
      return current
    } finally {
      db.close()
    }
  }

  return {
    entries,
    async scores(tracks, query, { signal } = {}) {
      const eligible = await entries(tracks, query.model, {
        signal,
        version: embeddingVersion(query),
      })
      const scores = new Map()
      for (const row of eligible) {
        try {
          scores.set(row.id, cosine(query.embedding, row.embedding))
        } catch {
          /* Rebuild invalid entries. */
        }
      }
      return { scores, indexed: scores.size, total: tracks.audioIds().length }
    },
  }
}
