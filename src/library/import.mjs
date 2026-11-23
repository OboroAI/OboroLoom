import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readdir, realpath, stat } from 'node:fs/promises'
import { basename, dirname, extname, join, relative, resolve } from 'node:path'
import { AUDIO_EXTENSIONS } from '../constants/storage.mjs'
import { createLocalTracks } from '../local-tracks.mjs'
import { readJson, writeJson } from '../storage/json.mjs'
import { withWriter } from '../storage/lock.mjs'
import { probeFile } from './file-audio.mjs'

async function audioFiles(directory, signal) {
  const files = []
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    signal?.throwIfAborted()
    const path = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...(await audioFiles(path, signal)))
    if (
      entry.isFile() &&
      AUDIO_EXTENSIONS.has(extname(entry.name).toLowerCase())
    )
      files.push(path)
  }

  return files
}

async function contentsHash(path, signal) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path, { signal }))
    hash.update(chunk)
  return hash.digest('hex')
}

function readTags(path, { duration, tags }) {
  const tag = Object.fromEntries(
    Object.entries(tags).map(([k, v]) => [
      k.toLowerCase().replace(/[^a-z0-9]/g, ''),
      String(v).trim(),
    ]),
  )
  const bpm = Number(tag.bpm || tag.tbpm)
  const artistMbids = tag.musicbrainzartistid
    ?.split(/[;,/]/)
    .map(id => id.trim())
    .filter(Boolean)
  return {
    title: tag.title || basename(path, extname(path)),
    artist: tag.artist || tag.albumartist || 'Unknown artist',
    duration,
    album: tag.album,
    albumArtist: tag.albumartist,
    genre: tag.genre,
    bpm: Number.isFinite(bpm) && bpm > 0 ? bpm : undefined,
    year: tag.date?.slice(0, 4),
    isrc: tag.isrc || tag.tsrc,
    recordingMbid: tag.musicbrainztrackid || tag.musicbrainzrecordingid,
    releaseMbid: tag.musicbrainzalbumid,
    artistMbids,
  }
}

function stamp(info) {
  return [info.dev, info.ino, info.size, info.ctimeNs, info.mtimeNs].join('-')
}

async function fromFolder(source, target, previous, { signal, onProgress }) {
  const files = await audioFiles(source, signal)
  const byFile = new Map(
    previous
      .filter(track => track.file)
      .map(track => [resolve(dirname(target), track.file), track]),
  )
  const byHash = new Map(
    previous
      .filter(track => track.importSource?.root === source)
      .map(track => [track.importSource.sha256, track]),
  )
  const seen = new Set()
  const present = new Set(files)
  const tracks = [],
    warnings = []

  for (const [i, path] of files.entries()) {
    signal?.throwIfAborted()
    onProgress?.({
      stage: 'import',
      completed: i,
      total: files.length,
      message: basename(path),
    })
    const before = byFile.get(path)
    try {
      const signature = stamp(await stat(path, { bigint: true }))
      if (
        before?.importSource?.stamp === signature &&
        before.importSource.root === source
      ) {
        tracks.push(before)
        seen.add(before.id)
        continue
      }
      const tags = await probeFile(path, signal)
      const sha256 = await contentsHash(path, signal)
      const sameBytes = byHash.get(sha256)
      const moved =
        sameBytes &&
        !present.has(resolve(dirname(target), sameBytes.file)) &&
        !seen.has(sameBytes.id)
      const id =
        before?.id ||
        (moved && sameBytes.id) ||
        'file:' + createHash('sha256').update(path).digest('hex')
      if (stamp(await stat(path, { bigint: true })) !== signature)
        throw new Error('File changed during import')
      tracks.push({
        ...before,
        ...readTags(path, tags),
        id,
        file: relative(dirname(target), path),
        importSource: { version: 1, root: source, stamp: signature, sha256 },
      })
      seen.add(id)
    } catch (error) {
      signal?.throwIfAborted()
      if (error.code === 'ENOENT' && /ffprobe/.test(error.message))
        throw new Error('Install FFmpeg and ffprobe to import an audio folder')
      warnings.push(`${relative(source, path)}: ${error.message}`)
    }
  }
  // Preserve entries from other imports and manual catalog edits.
  tracks.push(
    ...previous.filter(
      track => track.importSource?.root !== source && !seen.has(track.id),
    ),
  )
  onProgress?.({
    stage: 'import',
    completed: files.length,
    total: files.length,
    message: 'Folder scanned',
  })

  return { tracks, warnings }
}

export async function importLibrary(sourcePath, catalogPath, options = {}) {
  const source = await realpath(sourcePath)
  const target = await realpath(catalogPath).catch(error => {
    if (error.code === 'ENOENT') return resolve(catalogPath)
    throw error
  })

  const info = await stat(source)
  if (!info.isDirectory() && extname(source).toLowerCase() !== '.json')
    throw new Error('Choose a music folder or JSON catalog')
  return withWriter(target, async () => {
    const previous = await readJson(target, [])
    let imported
    if (info.isDirectory()) {
      imported = await fromFolder(source, target, previous, options)
    } else {
      const entries = await readJson(source)
      if (!Array.isArray(entries))
        throw new Error('Expected a JSON array of tracks')
      const tracks = entries.map(track =>
        track.file
          ? {
              ...track,
              file: relative(
                dirname(target),
                resolve(dirname(source), track.file),
              ),
            }
          : track,
      )
      imported = { tracks, warnings: [] }
    }
    createLocalTracks(imported.tracks, { root: dirname(target) })
    const before = new Map(
      previous.map(track => [track.id, JSON.stringify(track)]),
    )
    const ids = new Set(imported.tracks.map(track => track.id))
    const summary = {
      ...imported,
      added: imported.tracks.filter(track => !before.has(track.id)).length,
      updated: imported.tracks.filter(
        track =>
          before.has(track.id) &&
          JSON.stringify(track) !== before.get(track.id),
      ).length,
      removed: previous.filter(track => !ids.has(track.id)).length,
    }
    await writeJson(target, imported.tracks, options.signal)
    return summary
  })
}
