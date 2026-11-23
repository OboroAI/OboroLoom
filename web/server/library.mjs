import { open, readFile } from 'node:fs/promises'
import { dirname, extname } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createLocalTracks } from '../../src/local-tracks.mjs'
import {
  makeWaveform,
  makeFragment,
  validateFragment,
} from '../../src/audio.mjs'
import { MIME_TYPES } from '../constants/server.mjs'
import { fail, json } from './http.mjs'

export async function openLibrary(catalog) {
  const value = JSON.parse(await readFile(catalog, 'utf8'))
  return createLocalTracks(Array.isArray(value) ? value : value.tracks, {
    root: dirname(catalog),
  })
}
function rangeFor(header, size) {
  if (!header) return [0, size - 1]
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match || !(match[1] || match[2])) throw fail(416, 'Invalid audio range')
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]))
  const end =
    match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  if (start > end || start >= size || !Number.isSafeInteger(start))
    throw fail(416, 'Range outside the track')
  return [start, end]
}
function rangeHeaders(req, res, size, type) {
  const [start, end] = rangeFor(req.headers.range, size)
  res.writeHead(req.headers.range ? 206 : 200, {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Content-Length': end - start + 1,
    ...(req.headers.range && {
      'Content-Range': `bytes ${start}-${end}/${size}`,
    }),
  })

  return { start, end }
}
export async function serveAudio({
  req,
  res,
  kind,
  id,
  fragment,
  context,
  signal,
}) {
  const local = await context.tracks.get(id, { signal })
  const track = local ?? (await context.findShown(id))
  if (!track) throw fail(404, 'Recording not found')
  if (fragment) validateFragment(fragment, track.duration)
  const file = local && (await context.tracks.audioFile?.(id, { signal }))
  if (kind === 'stream' && file && !fragment)
    return streamFile(req, res, file, signal)
  if (kind === 'wave' && file)
    return json(res, await context.tracks.waveform(track, { signal }))
  if (kind === 'wave') {
    const bytes = await playbackBytes(context, local, track, signal)
    return json(res, await makeWaveform(bytes, signal, track.duration))
  }

  const bytes = file
    ? await context.tracks.readFragment(track, fragment, { signal })
    : await remoteStream(context, local, track, fragment, signal)
  const { start, end } = rangeHeaders(
    req,
    res,
    bytes.length,
    fragment ? 'audio/wav' : 'application/octet-stream',
  )
  res.end(bytes.subarray(start, end + 1))
}

async function streamFile(req, res, file, signal) {
  const handle = await open(file.path)
  try {
    const { size } = await handle.stat()
    const range = rangeHeaders(
      req,
      res,
      size,
      MIME_TYPES[extname(file.path).toLowerCase()] ||
        'application/octet-stream',
    )
    await pipeline(handle.createReadStream(range), res, { signal })
  } finally {
    await handle.close()
  }
}

async function playbackBytes(context, local, track, signal) {
  if (local) {
    const bytes = await context.tracks.readAudio(local, { signal })
    if (bytes) return bytes
    track = await context.findShown(local.id)
  }

  const recording =
    track && (await context.suite.readPlaybackAudio(track, { signal }))
  if (!recording) throw fail(404, 'No permitted audio for this recording')
  return recording
}

async function remoteStream(context, local, track, fragment, signal) {
  const bytes = await playbackBytes(context, local, track, signal)
  return fragment ? makeFragment(bytes, fragment, signal) : bytes
}
