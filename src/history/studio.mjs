import { createHash } from 'node:crypto'
import { open } from 'node:fs/promises'
import { RATING_VALUES, STUDIO_IMPORT_LIMIT } from '../constants/history.mjs'
import { createIdentityResolver } from './identities.mjs'
import { trim, writeRating, writeSeen } from './records.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
const time = v =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null
const text = value => (typeof value === 'string' ? value : undefined)
const strings = (source, fields) =>
  Object.fromEntries(
    fields
      .filter(key => typeof source?.[key] === 'string')
      .map(key => [key, source[key]]),
  )

export async function readStudioHistory(path) {
  const file = await open(path, 'r')
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > STUDIO_IMPORT_LIMIT)
      throw Error('Studio history must be a regular JSON file up to 64 MiB')
    const bytes = await file.readFile()
    let value
    try {
      value = JSON.parse(bytes.toString('utf8'))
    } catch {
      throw Error('Invalid Studio history JSON')
    }
    if (value?.version !== 1 || !Array.isArray(value.records))
      throw Error('Expected a Studio v1 history file with a records array')
    return { digest: digest(bytes), records: value.records }
  } finally {
    await file.close()
  }
}

function contextOf(value) {
  const input = value?.input
  if (time(value?.foundAt) === null || !['track', 'text'].includes(input?.mode))
    return
  const request = strings(input, [
    'mode',
    'text',
    'model',
    'depth',
    'catalogQuery',
  ])
  if (input.preferences)
    request.preferences = strings(input.preferences, [
      'genre',
      'mood',
      'tempo',
      'instrument',
      'vocals',
    ])
  const options = input.options ?? {}
  if (typeof options.diversity === 'string')
    request.diversity = options.diversity
  if (typeof options.excludeSeen === 'boolean')
    request.hideSeen = options.excludeSeen
  if (typeof options.excludeKnown === 'boolean')
    request.hideKnown = options.excludeKnown
  if (Array.isArray(input.libraryIds))
    request.libraryIds = input.libraryIds.filter(id => typeof id === 'string')
  if (input.mode === 'track') {
    if (typeof value.reference?.id === 'string')
      request.referenceId = value.reference.id
    const { startSeconds, endSeconds } = input.fragment ?? {}
    if (
      time(startSeconds) !== null &&
      Number.isFinite(endSeconds) &&
      endSeconds > startSeconds
    )
      request.fragment = { startSeconds, endSeconds }
  }

  return { created: value.foundAt, request }
}

// Historical playback URLs may be signed or provider-specific. Only public catalog links migrate.
function publicLinks(track) {
  const links = {}
  for (const key of [
    'url',
    'sourceUrl',
    'artwork',
    'coverUrl',
    'licenseUrl',
    'spotifyUrl',
  ]) {
    try {
      const url = new URL(track[key])
      if (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash
      )
        links[key] = url.href
    } catch {}
  }

  return links
}

function catalogFields(track) {
  const fields = strings(track, [
    'album',
    'provider',
    'providerTrackId',
    'source',
    'matchType',
    'recordingMbid',
    'isrc',
    'license',
    'audioPolicy',
  ])
  for (const key of ['catalogScore', 'score', 'duration'])
    if (Number.isFinite(track[key])) fields[key] = track[key]
  for (const key of ['isrcs', 'artistMbids'])
    if (Array.isArray(track[key]))
      fields[key] = track[key].filter(v => typeof v === 'string')
  if (/^spotify:track:[A-Za-z0-9]{22}$/.test(track.spotifyUri ?? ''))
    fields.spotifyUri = track.spotifyUri
  return fields
}

function normalize(row) {
  if (
    !/^[a-f0-9]{32}$/i.test(row?.id || '') ||
    typeof row.identity !== 'string'
  )
    return
  const old = row.track ?? {}
  const id = 'studio:' + row.id.toLowerCase()
  const artist = text(old.artist) || text(row.artist),
    title = text(old.title) || text(row.title)
  if (!artist?.trim() || !title?.trim()) return
  const track = {
    provider: 'studio',
    ...catalogFields(old),
    ...publicLinks(old),
    id,
    artist,
    title,
    hasAudio: false,
    canPreview: false,
  }

  return {
    id: row.id,
    track,
    legacyKey:
      'studio:' +
      digest(
        JSON.stringify([row.identity, artist, title, track.duration ?? null]),
      ),
    context: contextOf(row.discovery),
    seenAt: time(row.seenAt),
    ratedAt: time(row.ratedAt),
    rating: row.rating,
  }
}

function storeSearches(db, batches) {
  const insert = db.prepare('INSERT OR IGNORE INTO searches VALUES (?,?,?,?,?)')
  const update = db.prepare('UPDATE searches SET results=? WHERE id=?')
  for (const [id, { created, request, tracks }] of batches) {
    const rows = [...tracks.values()]
    if (
      !insert.run(
        id,
        created,
        JSON.stringify(request),
        JSON.stringify(rows),
        '{}',
      ).changes
    ) {
      const saved = JSON.parse(
        db.prepare('SELECT results FROM searches WHERE id=?').get(id).results,
      )
      const combined = new Map(
        [...saved, ...rows].map(track => [track.id, track]),
      )
      update.run(JSON.stringify([...combined.values()]), id)
    }
  }
}

function importRow(db, resolve, batches, row) {
  const { track, context, rating, seenAt, ratedAt } = row
  const searchId = context
    ? 'studio-search:' + digest(JSON.stringify(context))
    : 'studio-rating:' + row.id
  if (context) {
    if (!batches.has(searchId))
      batches.set(searchId, { ...context, tracks: new Map() })
    batches.get(searchId).tracks.set(track.id, track)
  }

  const identity = resolve(track, [row.legacyKey])
  if (context)
    db.prepare('INSERT OR IGNORE INTO search_recordings VALUES (?,?,?)').run(
      searchId,
      track.id,
      identity,
    )
  writeSeen(db, identity, seenAt, track)
  return (
    RATING_VALUES.has(rating) &&
    writeRating(
      db,
      identity,
      {
        stamp: ratedAt,
        rating,
        searchId,
        track,
        request: JSON.stringify(context?.request ?? {}),
      },
      true,
    )
  )
}

export function importStudioRecords(db, source) {
  const result = {
    records: 0,
    ratings: 0,
    searches: 0,
    skipped: 0,
    alreadyImported: false,
  }
  if (
    db.prepare('SELECT 1 FROM studio_imports WHERE digest=?').get(source.digest)
  )
    return { ...result, alreadyImported: true }
  const resolve = createIdentityResolver(db),
    batches = new Map()
  for (const raw of source.records) {
    const row = normalize(raw)
    if (!row) {
      result.skipped++
      continue
    }
    if (importRow(db, resolve, batches, row)) result.ratings++
    result.records++
  }
  storeSearches(db, batches)
  result.searches = batches.size
  db.prepare('INSERT INTO studio_imports VALUES (?)').run(source.digest)
  trim(db)
  return result
}
