import { spawn } from 'node:child_process'
import {
  AUDIO_FORMATS,
  DECODE_TIMEOUT_MS,
  FRAGMENT_LIMITS,
  FRAGMENT_SAMPLE_RATE,
  MAX_AUDIO_BYTES,
  WAVEFORM_MAX_PEAKS,
  WAVEFORM_SAMPLE_RATE,
} from './constants/audio.mjs'

export { FRAGMENT_LIMITS, MAX_AUDIO_BYTES } from './constants/audio.mjs'

const failure = (status, message) =>
  Object.assign(new Error(message), { status })

export function isAudioBytes(audio) {
  return (
    audio instanceof Uint8Array &&
    audio.byteLength > 0 &&
    audio.byteLength <= MAX_AUDIO_BYTES
  )
}

export function requireAudioBytes(audio) {
  if (!isAudioBytes(audio))
    throw new TypeError('Audio must be a nonempty Uint8Array of at most 32 MiB')
}

export function validateFragment(fragment, duration) {
  if (
    !fragment ||
    typeof fragment !== 'object' ||
    Array.isArray(fragment) ||
    Object.keys(fragment).some(
      key => !['startSeconds', 'endSeconds'].includes(key),
    ) ||
    !Number.isFinite(fragment.startSeconds) ||
    !Number.isFinite(fragment.endSeconds) ||
    fragment.startSeconds < 0 ||
    (duration === undefined &&
      fragment.endSeconds > FRAGMENT_LIMITS.sourceSeconds) ||
    fragment.endSeconds - fragment.startSeconds <
      FRAGMENT_LIMITS.minSeconds - 1e-6 ||
    fragment.endSeconds - fragment.startSeconds >
      FRAGMENT_LIMITS.maxSeconds + 1e-6
  )
    throw failure(400, 'Выберите фрагмент длительностью от 1 до 120 секунд.')

  if (
    duration !== undefined &&
    (!Number.isFinite(duration) ||
      duration <= 0 ||
      fragment.endSeconds > duration)
  )
    throw failure(400, 'Фрагмент выходит за границы выбранного трека.')

  return {
    startSeconds: fragment.startSeconds,
    endSeconds: fragment.endSeconds,
  }
}

function decodeArgs(sampleRate, fragment, seconds) {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',

    '-protocol_whitelist',
    'pipe',
    '-format_whitelist',
    AUDIO_FORMATS,
    '-threads',
    '1',
    '-i',
    'pipe:0',

    ...(fragment
      ? ['-ss', String(fragment.startSeconds), '-t', String(seconds)]
      : []),

    '-map',
    '0:a:0',
    '-vn',
    '-sn',
    '-dn',
    '-ac',
    '1',
    '-ar',
    String(sampleRate),
    '-f',
    's16le',
    'pipe:1',
  ]
}

function decodeReferencePcm(bytes, { sampleRate, fragment, signal }) {
  signal?.throwIfAborted()
  const seconds = fragment
    ? fragment.endSeconds - fragment.startSeconds
    : FRAGMENT_LIMITS.sourceSeconds
  const limit = Math.ceil(seconds * sampleRate) * 2
  const maxBytes = limit + (fragment ? 4 : 0)
  const args = decodeArgs(sampleRate, fragment, seconds)

  return new Promise((resolve, reject) => {
    const proc = spawn(process.env.OBORO_FFMPEG || 'ffmpeg', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const parts = []
    let size = 0
    let settled = false

    const finish = (error, result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve(result)
    }

    const stop = error => {
      proc.kill('SIGKILL')
      finish(error)
    }
    const abort = () => stop(failure(499, 'Подготовка аудио отменена.'))

    const timer = setTimeout(() => {
      stop(failure(504, 'Не удалось подготовить выбранное аудио вовремя.'))
    }, DECODE_TIMEOUT_MS)
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()

    proc.on('error', () =>
      finish(failure(503, 'FFmpeg для анализа фрагмента не установлен.')),
    )
    proc.stdout.on('data', chunk => {
      if (settled) return
      size += chunk.length
      if (size > maxBytes) {
        stop(
          failure(
            413,
            'Трек превышает предел 30 минут для редактора фрагмента.',
          ),
        )
        return
      }
      parts.push(chunk)
    })

    proc.stderr.resume()
    proc.stdin.on('error', () => {})
    proc.on('close', code => {
      if (settled) return
      if (code !== 0 || !size || size % 2) {
        finish(failure(422, 'Аудиофайл не удалось декодировать.'))
        return
      }

      // Metadata can overstate the file's duration. Allow only decoder rounding.
      if (fragment && size < limit - Math.ceil(sampleRate * 0.002) * 2) {
        finish(failure(400, 'Фрагмент выходит за границы аудиофайла.'))
        return
      }
      finish(null, Buffer.concat(parts, size))
    })

    proc.stdin.end(bytes)
  })
}

export function wavHeader(size, sampleRate) {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + size, 4)

  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)

  header.write('data', 36)
  header.writeUInt32LE(size, 40)

  return header
}

export async function makeFragment(bytes, fragment, signal) {
  validateFragment(fragment)

  const pcm = await decodeReferencePcm(bytes, {
    sampleRate: FRAGMENT_SAMPLE_RATE,
    fragment,
    signal,
  })

  return Buffer.concat([wavHeader(pcm.length, FRAGMENT_SAMPLE_RATE), pcm])
}

export async function makeWaveform(bytes, signal, metadataDuration) {
  const sampleRate = WAVEFORM_SAMPLE_RATE
  const pcm = await decodeReferencePcm(bytes, { sampleRate, signal })

  // A transcoded MP3 may contain a few padding samples beyond the metadata duration.
  // Use the common playable range so selecting the waveform's end also passes search validation.
  const samples = Math.min(
    pcm.length / 2,
    Number.isFinite(metadataDuration) && metadataDuration > 0
      ? Math.floor(metadataDuration * sampleRate)
      : pcm.length / 2,
  )

  const count = Math.min(WAVEFORM_MAX_PEAKS, samples)
  const peaks = []
  for (let index = 0; index < count; index++) {
    const start = Math.floor((index * samples) / count)
    const end = Math.floor(((index + 1) * samples) / count)
    let peak = 0
    for (let sample = start; sample < end; sample++) {
      peak = Math.max(peak, Math.abs(pcm.readInt16LE(sample * 2)) / 32768)
    }
    peaks.push(Math.round(peak * 10000) / 10000)
  }

  return { duration: samples / sampleRate, peaks }
}
