import { spawn } from 'node:child_process'
import { open } from 'node:fs/promises'
import {
  AUDIO_FORMATS,
  DECODE_TIMEOUT_MS,
  FRAGMENT_LIMITS,
  MAX_AUDIO_BYTES,
  WAVEFORM_MAX_PEAKS,
  WAVEFORM_SAMPLE_RATE,
} from '../constants/audio.mjs'
import {
  INDEX_SAMPLE_RATE,
  INDEX_WINDOW_COUNT,
  INDEX_WINDOW_SECONDS,
} from '../constants/storage.mjs'
import { validateFragment, wavHeader } from '../audio.mjs'

export const sourceWindows = Symbol('local source windows')
export const preparedFragment = Symbol('prepared local fragment')

async function decode(executable, args, path, maxBytes, signal, consume) {
  signal?.throwIfAborted()
  const file = await open(path, 'r')
  try {
    if (!(await file.stat()).isFile())
      throw new Error('Local audio must be a regular file')
    const deadline = AbortSignal.timeout(DECODE_TIMEOUT_MS)
    const stop = signal ? AbortSignal.any([deadline, signal]) : deadline
    return await new Promise((resolve, reject) => {
      const child = spawn(executable, args, {
        stdio: [file.fd, 'pipe', 'pipe'],
        signal: stop,
        killSignal: 'SIGKILL',
      })
      const chunks = []
      let total = 0,
        reason = ''
      child.once('error', reject)
      child.stdout.on('data', chunk => {
        total += chunk.length
        if (total > maxBytes) child.kill('SIGKILL')
        else if (consume) consume(chunk)
        else chunks.push(chunk)
      })
      child.stderr.on('data', chunk => {
        reason = (reason + chunk).slice(-500)
      })
      child.once('close', code => {
        if (code !== 0 || !total || total > maxBytes)
          reject(new Error(reason.trim() || 'Local audio could not be decoded'))
        else resolve(consume ? total : Buffer.concat(chunks, total))
      })
    })
  } finally {
    await file.close()
  }
}

function inputOptions() {
  // Only the already-open regular file is accessible to the demuxer.
  return ['-protocol_whitelist', 'fd,pipe', '-format_whitelist', AUDIO_FORMATS]
}

export async function probeFile(path, signal) {
  const raw = await decode(
    process.env.OBORO_FFPROBE || 'ffprobe',
    [
      '-v',
      'error',
      ...inputOptions(),
      '-select_streams',
      'a:0',
      '-show_entries',
      'format=duration:format_tags:stream=duration:stream_tags',
      '-of',
      'json',
      'fd:',
    ],
    path,
    256 * 1024,
    signal,
  )
  const { format, streams } = JSON.parse(raw)
  const stream = streams?.[0]
  const duration = Number(stream?.duration || format?.duration)
  if (!stream || !Number.isFinite(duration) || duration <= 0)
    throw new Error('Missing audio stream or duration')
  return { duration, tags: { ...format.tags, ...stream.tags } }
}

function decodePcm(path, start, seconds, rate, signal, consume) {
  return decode(
    process.env.OBORO_FFMPEG || 'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      ...inputOptions(),
      '-threads',
      '1',
      '-ss',
      String(start),
      '-i',
      'fd:',
      '-t',
      String(seconds),
      '-map',
      '0:a:0',
      '-vn',
      '-sn',
      '-dn',
      '-ac',
      '1',
      '-ar',
      String(rate),
      '-f',
      's16le',
      'pipe:1',
    ],
    path,
    Math.ceil(seconds * rate + 2) * 2,
    signal,
    consume,
  )
}

export async function readFileFragment(path, interval, signal) {
  const { duration } = await probeFile(path, signal)
  const { startSeconds, endSeconds } = validateFragment(interval, duration)
  const seconds = endSeconds - startSeconds
  const pcm = await decodePcm(
    path,
    startSeconds,
    seconds,
    INDEX_SAMPLE_RATE,
    signal,
  )
  if (pcm.length < (seconds - 0.002) * INDEX_SAMPLE_RATE * 2)
    throw new Error('Fragment exceeds the playable file duration')
  const wav = Buffer.concat([wavHeader(pcm.length, INDEX_SAMPLE_RATE), pcm])
  wav[preparedFragment] = duration
  return wav
}

async function sampleWindows(path, duration, signal) {
  const totalSeconds = INDEX_WINDOW_COUNT * INDEX_WINDOW_SECONDS
  const count = Math.min(
    INDEX_WINDOW_COUNT,
    Math.ceil(duration / INDEX_WINDOW_SECONDS),
  )
  const chunks = [],
    windows = []
  for (let i = 0; i < count; i++) {
    const start =
      duration > totalSeconds
        ? (i * (duration - INDEX_WINDOW_SECONDS)) / (INDEX_WINDOW_COUNT - 1)
        : i * INDEX_WINDOW_SECONDS
    const seconds = Math.min(INDEX_WINDOW_SECONDS, duration - start)
    const pcm = await decodePcm(path, start, seconds, INDEX_SAMPLE_RATE, signal)
    chunks.push(pcm)
    windows.push({
      startSeconds: start,
      durationSeconds: pcm.length / (INDEX_SAMPLE_RATE * 2),
    })
  }

  const pcm = Buffer.concat(chunks)
  const bytes = Buffer.concat([wavHeader(pcm.length, INDEX_SAMPLE_RATE), pcm])
  bytes[sourceWindows] = { duration, windows }
  return bytes
}

export async function readLocalAudio(path, { duration, fragment, signal }) {
  const file = await open(path, 'r')
  try {
    const info = await file.stat()
    if (!info.isFile() || !info.size)
      throw new Error('Local audio must be a nonempty regular file')
    if (!duration && info.size <= MAX_AUDIO_BYTES) {
      try {
        duration = (await probeFile(path, signal)).duration
      } catch {
        signal?.throwIfAborted()
      }
    }
    if (
      info.size <= MAX_AUDIO_BYTES &&
      !(duration > FRAGMENT_LIMITS.sourceSeconds)
    ) {
      const bytes = Buffer.allocUnsafe(info.size)
      let offset = 0
      while (offset < bytes.length) {
        signal?.throwIfAborted()
        const read = await file.read(
          bytes,
          offset,
          bytes.length - offset,
          offset,
        )
        if (!read.bytesRead)
          throw new Error('Local audio changed while reading')
        offset += read.bytesRead
      }
      return bytes
    }
  } finally {
    await file.close()
  }
  if (fragment) return readFileFragment(path, fragment, signal)
  return sampleWindows(path, (await probeFile(path, signal)).duration, signal)
}

export async function fileWaveform(path, signal) {
  const { duration } = await probeFile(path, signal)
  const rate = WAVEFORM_SAMPLE_RATE
  const samples = Math.max(1, Math.round(rate * duration))
  const peaks = new Array(Math.min(samples, WAVEFORM_MAX_PEAKS)).fill(0)
  let position = 0,
    trailing = null

  function accumulate(chunk) {
    if (trailing !== null)
      chunk = Buffer.concat([Buffer.from([trailing]), chunk])
    trailing = chunk.length % 2 ? chunk.at(-1) : null
    for (
      let i = 0;
      i + 1 < chunk.length && position < samples;
      i += 2, position++
    ) {
      const index = Math.floor((position / samples) * peaks.length)
      peaks[index] = Math.max(
        peaks[index],
        Math.abs(chunk.readInt16LE(i) / 32768),
      )
    }
  }

  const length = await decodePcm(path, 0, duration, rate, signal, accumulate)
  const actualDuration = Math.min(duration, length / (2 * rate))
  return {
    duration: actualDuration,
    peaks: peaks
      .slice(0, Math.ceil((position / samples) * peaks.length))
      .map(peak => Math.round(peak * 10000) / 10000),
  }
}
