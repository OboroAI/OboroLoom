import { createHash } from 'node:crypto'
import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import {
  defaultEmbeddingCache,
  EMBEDDING_CACHE_BYTES,
  EMBEDDING_ENTRY_BYTES,
} from '../constants/storage.mjs'
import { readJson, writeJson } from '../storage/json.mjs'

const hash = key =>
  createHash('sha256').update(JSON.stringify(key)).digest('hex')

async function prune(directory, maxBytes) {
  const files = []
  let size = 0
  for (const name of await readdir(directory)) {
    if (!/^[0-9a-f]{64}\.json$/.test(name)) continue
    const path = join(directory, name)
    const info = await stat(path).catch(() => null)
    if (info) {
      files.push({ path, size: info.size, time: info.mtimeMs })
      size += info.size
    }
  }
  if (size <= maxBytes) return
  for (const file of files.sort((a, b) => a.time - b.time)) {
    await rm(file.path, { force: true })
    size -= file.size
    if (size <= maxBytes * 0.9) break
  }
}

// Directory is dedicated to derived data. An inaccessible cache never prevents inference.
export function createEmbeddingCache({
  directory = defaultEmbeddingCache(),
  maxBytes = EMBEDDING_CACHE_BYTES,
} = {}) {
  let bytesUntilTrim = 0
  let maintenance = Promise.resolve()
  async function trim(bytes) {
    bytesUntilTrim -= bytes
    if (bytesUntilTrim > 0) return
    bytesUntilTrim = Math.min(4 * EMBEDDING_ENTRY_BYTES, maxBytes * 0.05)
    maintenance = maintenance
      .catch(() => {})
      .then(() => prune(directory, maxBytes))
    await maintenance
  }

  return {
    async get(key, validate) {
      if (!directory) return
      try {
        const path = join(directory, hash(key) + '.json')
        const info = await stat(path)
        if (info.size > EMBEDDING_ENTRY_BYTES) return
        const entry = await readJson(path)
        if (
          entry.version === 1 &&
          JSON.stringify(entry.key) === JSON.stringify(key)
        )
          return validate(entry.value)
      } catch {
        /* Miss on corruption, eviction or unavailable storage. */
      }
    },
    async put(key, value, signal) {
      if (!directory) return
      try {
        const entry = { version: 1, key, value }
        const size = Buffer.byteLength(JSON.stringify(entry)) + 1
        if (size > Math.min(EMBEDDING_ENTRY_BYTES, maxBytes)) return
        await writeJson(join(directory, hash(key) + '.json'), entry, signal)
        await trim(size)
      } catch {
        signal?.throwIfAborted()
      }
    },
  }
}
