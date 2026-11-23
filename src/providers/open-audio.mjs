import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { MAX_AUDIO_BYTES } from '../constants/audio.mjs'
import { OPEN_AUDIO_CACHE_BYTES } from '../constants/providers.mjs'
import { normalizedName } from '../text.mjs'
import { boundedLimit, ranked } from './candidates.mjs'
import { createTransport, publicLink } from './transport.mjs'

function validateManifest(manifest) {
  if (manifest?.version !== 1 || !Array.isArray(manifest.recordings))
    throw new Error('Unsupported open audio manifest')
  const records = new Map()
  for (const row of manifest.recordings) {
    const required = [
      row.id,
      row.title,
      row.artist,
      row.license,
      row.attribution,
    ]
    if (
      !required.every(value => typeof value === 'string' && value.trim()) ||
      !publicLink(row.audioUrl) ||
      !publicLink(row.sourceUrl) ||
      !publicLink(row.licenseUrl) ||
      !/^[a-f0-9]{64}$/.test(row.sha256)
    ) {
      throw new Error(
        'Open audio entries require identification, attribution, HTTPS sources, license and SHA-256',
      )
    }
    const id = `open-audio:${row.id}`
    if (records.has(id)) throw new Error('Duplicate open audio ID')
    records.set(id, row)
  }

  return records
}

function formatAllowed(bytes) {
  const magic = bytes.toString('ascii', 0, 4)
  return (
    magic === 'OggS' ||
    magic === 'fLaC' ||
    (magic === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE') ||
    bytes.toString('ascii', 0, 3) === 'ID3' ||
    (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) ||
    bytes.toString('ascii', 4, 8) === 'ftyp'
  )
}

function asTrack(id, record) {
  const {
    title,
    artist,
    album,
    genre,
    duration,
    license,
    licenseUrl,
    attribution,
    sourceUrl,
    recordingMbid,
    isrc,
  } = record
  return {
    id,
    title,
    artist,
    album,
    genre,
    duration,
    license,
    licenseUrl,
    attribution,
    sourceUrl,
    recordingMbid,
    isrc,
    url: sourceUrl,
    provider: 'open-audio',
    hasAudio: record.allowAnalysis === true,
    canPreview: record.allowPlayback === true,
    audioSource: 'open-audio',
    audioSourceId: id,
  }
}

export function createOpenAudio(config = {}, options) {
  const api = createTransport('Open audio', options)
  const cache = new Map()
  let totalBytes = 0
  let records
  function remember(key, bytes) {
    while (cache.size && totalBytes + bytes.length > OPEN_AUDIO_CACHE_BYTES) {
      const [key, removed] = cache.entries().next().value
      cache.delete(key)
      totalBytes -= removed.length
    }
    if (!cache.has(key)) {
      cache.set(key, bytes)
      totalBytes += bytes.length
    }
  }

  async function catalog() {
    if (!config.enabled) throw new Error('Open audio is disabled')
    if (!records) {
      const file =
        config.manifest ||
        new URL('../../examples/demo/open-audio.json', import.meta.url)
      records = validateManifest(
        typeof file === 'object' && !(file instanceof URL)
          ? file
          : JSON.parse(await readFile(file, 'utf8')),
      )
    }
    return records
  }

  async function readAudio(track, { signal, playback = false } = {}) {
    signal?.throwIfAborted()
    const record = (await catalog()).get(track.audioSourceId ?? track.id)
    if (
      !record ||
      record[playback ? 'allowPlayback' : 'allowAnalysis'] !== true
    )
      return null
    const cached = cache.get(record.sha256)
    if (cached) return Buffer.from(cached)
    const bytes = await api.bytes(record.audioUrl, {
      signal,
      limit: MAX_AUDIO_BYTES,
    })
    if (
      !formatAllowed(bytes) ||
      createHash('sha256').update(bytes).digest('hex') !== record.sha256
    ) {
      throw new Error(
        'Open audio format or SHA-256 differs from the approved manifest',
      )
    }
    remember(record.sha256, bytes)
    return Buffer.from(bytes)
  }

  return {
    readAudio,
    check: async signal => {
      const [entry] = (await catalog()).entries()
      if (!entry) throw new Error('Open audio manifest is empty')
      const track = asTrack(...entry)
      const bytes = await readAudio(track, {
        signal,
        playback: !track.hasAudio,
      })
      if (!bytes)
        throw new Error('The first entry has no permitted audio access')
      return 'Open audio manifest and first recording verified'
    },
    async search({ query, explicitGenre, seed, acoustic, limit, signal }) {
      signal?.throwIfAborted()
      const terms = String(explicitGenre || query || seed?.genre || '')
        .split(/\s+/)
        .map(normalizedName)
        .filter(Boolean)
      const tracks = Array.from(await catalog(), ([id, record]) =>
        asTrack(id, record),
      )
        .map(track => {
          const name = normalizedName(
            [track.artist, track.title, track.genre, track.album].join(' '),
          )
          return {
            track,
            score: terms.filter(term => name.includes(term)).length,
          }
        })
        .filter(row => !terms.length || acoustic || row.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, boundedLimit(limit))
        .map(({ track }, i) => ranked(track, 'open-audio', i))
      return { tracks, warnings: [] }
    },
  }
}
