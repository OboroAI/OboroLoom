import { open } from 'node:fs/promises'
import { resolve } from 'node:path'
import { MAX_AUDIO_BYTES } from './audio.mjs'
import { identity } from './ranking.mjs'

const words = value => String(value ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .match(/[\p{L}\p{N}]+/gu) ?? []
const status = Object.freeze({ id: 'local', name: 'Local tracks', enabled: true })

export function createLocalTracks(entries, { root = process.cwd() } = {}) {
  const records = new Map()
  for (const { file, ...track } of entries) {
    if (![track.id, track.title, track.artist].every(value => typeof value === 'string' && value.trim()))
      throw new TypeError('Local tracks need a nonempty string id, title and artist')
    if (records.has(track.id)) throw new TypeError(`Duplicate local track id: ${track.id}`)
    if (file !== undefined && (typeof file !== 'string' || !file.trim()))
      throw new TypeError('The local track file must be a nonempty path')
    records.set(track.id, {
      track: Object.freeze(track),
      file: file === undefined ? undefined : resolve(root, file),
      searchable: words([track.title, track.artist, track.album, track.genre].filter(Boolean).join(' ')).join(' '),
    })
  }

  return {
    get(id, { signal } = {}) {
      signal?.throwIfAborted()
      return records.get(id)?.track
    },
    async readAudio(track, { signal } = {}) {
      signal?.throwIfAborted()
      const path = records.get(track.id)?.file
      if (path === undefined) return null
      const file = await open(path, 'r')
      try {
        const stat = await file.stat()
        if (!stat.isFile() || stat.size < 1 || stat.size > MAX_AUDIO_BYTES)
          throw new Error('Local audio must be a regular file of 1 byte to 32 MiB')
        const bytes = Buffer.allocUnsafe(stat.size)
        let offset = 0
        while (offset < bytes.length) {
          signal?.throwIfAborted()
          const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset)
          if (!bytesRead) throw new Error('Local audio file changed while reading')
          offset += bytesRead
        }
        signal?.throwIfAborted()
        return bytes
      } finally {
        await file.close()
      }
    },
    search({ seed, query, explicitGenre, profile, limit = 48, excludeIdentities = new Set(), acoustic = false, signal } = {}) {
      const terms = [...new Set(words(query || seed?.genre || seed?.artist))]
      const preferredGenres = (profile ?? []).map(({ genre }) => words(genre).join(' ')).filter(Boolean)
      const genre = words(explicitGenre).join(' ')
      const tracks = []
      for (const { track, file, searchable } of records.values()) {
        signal?.throwIfAborted()
        if (excludeIdentities.has(identity(track))) continue
        const genres = words(track.genre).join(' ')
        const matches = terms.filter(term => searchable.includes(term)).length
        const genreMatch = genre && genres.includes(genre)
        if (!acoustic && (genre ? !genreMatch : terms.length && !matches)) continue
        const catalogScore = matches + Number(Boolean(genreMatch)) +
          Number(preferredGenres.some(value => genres.includes(value)))
        tracks.push({
          ...track,
          candidateSources: ['local'],
          catalogScore,
          // A matching file is examined before a metadata-only entry with the same score.
          hasAudio: file !== undefined,
        })
      }
      tracks.sort((a, b) => b.catalogScore - a.catalogScore || Number(b.hasAudio) - Number(a.hasAudio))
      return { tracks: tracks.slice(0, limit), providers: [status], warnings: [] }
    },
  }
}
