import { spawn } from 'node:child_process'

export const MAX_AUDIO_BYTES = 32 * 1024 * 1024
export const FRAGMENT_LIMITS = Object.freeze({ minSeconds: 1, maxSeconds: 120, sourceSeconds: 1800 })
const AUDIO_FORMATS = 'wav,mp3,flac,ogg,aac,mov,matroska,webm,aiff,ape,wv,asf'

const failure = (status, message) => Object.assign(new Error(message), { status })

export function validateFragment(fragment, duration) {
  if (!fragment || typeof fragment !== 'object' || Array.isArray(fragment) ||
      Object.keys(fragment).some(key => !['startSeconds', 'endSeconds'].includes(key)) ||
      !Number.isFinite(fragment.startSeconds) || !Number.isFinite(fragment.endSeconds) ||
      fragment.startSeconds < 0 || fragment.endSeconds > FRAGMENT_LIMITS.sourceSeconds ||
      fragment.endSeconds - fragment.startSeconds < FRAGMENT_LIMITS.minSeconds - 1e-6 ||
      fragment.endSeconds - fragment.startSeconds > FRAGMENT_LIMITS.maxSeconds + 1e-6)
    throw failure(400, 'Выберите фрагмент длительностью от 1 до 120 секунд.')
  if (duration !== undefined && (!Number.isFinite(duration) || duration <= 0 || fragment.endSeconds > duration))
    throw failure(400, 'Фрагмент выходит за границы выбранного трека.')
  return { startSeconds: fragment.startSeconds, endSeconds: fragment.endSeconds }
}

function decodeReferencePcm(bytes, { sampleRate, fragment, signal }) {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const seconds = fragment ? fragment.endSeconds - fragment.startSeconds : FRAGMENT_LIMITS.sourceSeconds
    const limit = Math.ceil(seconds * sampleRate) * 2
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'pipe',
      '-format_whitelist', AUDIO_FORMATS, '-threads', '1', '-i', 'pipe:0',
      ...(fragment ? ['-ss', String(fragment.startSeconds), '-t', String(seconds)] : []),
      '-map', '0:a:0', '-vn', '-sn', '-dn', '-ac', '1', '-ar', String(sampleRate), '-f', 's16le', 'pipe:1']
    const proc = spawn(process.env.OBORO_FFMPEG || 'ffmpeg', args, { stdio: ['pipe', 'pipe', 'pipe'] })
    const parts = []
    let size = 0, settled = false
    const finish = (error, result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      error ? reject(error) : resolve(result)
    }
    const stop = error => { proc.kill('SIGKILL'); finish(error) }
    const abort = () => stop(failure(499, 'Подготовка аудио отменена.'))
    const timer = setTimeout(() => stop(failure(504, 'Не удалось подготовить выбранное аудио вовремя.')), 60000)
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
    proc.on('error', () => finish(failure(503, 'FFmpeg для анализа фрагмента не установлен.')))
    proc.stdout.on('data', chunk => {
      if (settled) return
      size += chunk.length
      if (size > limit + (fragment ? 4 : 0)) stop(failure(413, 'Трек превышает предел 30 минут для редактора фрагмента.'))
      else parts.push(chunk)
    })
    proc.stderr.resume()
    proc.stdin.on('error', () => {})
    proc.on('close', code => {
      if (code !== 0 || !size || size % 2) return finish(failure(422, 'Аудиофайл не удалось декодировать.'))
      // Never silently search a shortened interval when metadata exceeds the real file.
      if (fragment && size < limit - Math.ceil(sampleRate * 0.002) * 2)
        return finish(failure(400, 'Фрагмент выходит за границы аудиофайла.'))
      finish(null, Buffer.concat(parts, size))
    })
    proc.stdin.end(bytes)
  })
}

export async function makeFragment(bytes, fragment, signal) {
  validateFragment(fragment)
  const sampleRate = 32000
  const pcm = await decodeReferencePcm(bytes, { sampleRate, fragment, signal })
  const header = Buffer.alloc(44)
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

export async function makeWaveform(bytes, signal, metadataDuration) {
  const sampleRate = 12000
  const pcm = await decodeReferencePcm(bytes, { sampleRate, signal })
  // A transcoded MP3 may contain a few padding samples beyond the metadata duration.
  // Use the common playable range so selecting the waveform's end also passes search validation.
  const samples = Math.min(pcm.length / 2, Number.isFinite(metadataDuration) && metadataDuration > 0
    ? Math.floor(metadataDuration * sampleRate) : pcm.length / 2)
  const count = Math.min(1536, samples), peaks = []
  for (let index = 0; index < count; index++) {
    let peak = 0
    for (let sample = Math.floor(index * samples / count); sample < Math.floor((index + 1) * samples / count); sample++)
      peak = Math.max(peak, Math.abs(pcm.readInt16LE(sample * 2)) / 32768)
    peaks.push(Math.round(peak * 10000) / 10000)
  }
  return { duration: samples / sampleRate, peaks }
}
