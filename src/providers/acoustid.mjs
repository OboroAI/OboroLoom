import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { sourceWindows } from '../library/file-audio.mjs'
import { MAX_AUDIO_BYTES } from '../constants/audio.mjs'
import { isMusicBrainzId } from './listenbrainz/recordings.mjs'
import { createRateGate, createTransport } from './transport.mjs'

const run = promisify(execFile)
const waitForAcoustId = createRateGate(350)

async function localFingerprint(bytes, signal) {
  if (
    !Buffer.isBuffer(bytes) ||
    bytes[sourceWindows] ||
    !bytes.length ||
    bytes.length > MAX_AUDIO_BYTES
  )
    return
  const directory = await mkdtemp(join(tmpdir(), 'oboro-fingerprint-'))
  try {
    const path = join(directory, 'recording')
    await writeFile(path, bytes, { mode: 0o600, signal })
    let output
    try {
      output = await run('fpcalc', ['-json', '-length', '120', path], {
        signal,
        timeout: 60000,
        maxBuffer: 65536,
      })
    } catch {
      signal?.throwIfAborted()
      throw new Error(
        'AcoustID requires a working fpcalc (Chromaprint) executable and a decodable local recording',
      )
    }
    return JSON.parse(output.stdout)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

export function createAcoustId(config = {}, options = {}) {
  const api = createTransport('AcoustID', options)
  async function check(signal) {
    if (!config.enabled || !config.clientKey)
      throw new Error('AcoustID requires an application key')
    const { synthesizeDemo } = await import('../../examples/demo/generate.mjs')
    const sample = await localFingerprint(synthesizeDemo(), signal)
    if (
      !sample?.fingerprint ||
      sample.fingerprint.length > 65536 ||
      !(sample.duration > 0)
    ) {
      throw new Error('fpcalc did not produce a usable audio fingerprint')
    }
    await resolve(sample, signal)
    return 'AcoustID and local fpcalc connected'
  }

  async function resolve(seed, signal) {
    if (!config.enabled || !config.clientKey || seed.recordingMbid) return seed
    const stored = seed.fingerprint && {
      fingerprint: seed.fingerprint,
      duration: seed.duration,
    }
    const value =
      stored ||
      (await localFingerprint(
        await options.readReferenceAudio?.(seed, { signal }),
        signal,
      ))
    if (
      !value?.fingerprint ||
      value.fingerprint.length > 65536 ||
      !(value.duration > 0)
    )
      return seed
    await waitForAcoustId(signal)
    const data = await api.json('https://api.acoustid.org/v2/lookup', {
      method: 'POST',
      signal,
      body: new URLSearchParams({
        client: config.clientKey,
        format: 'json',
        meta: 'recordings',
        duration: String(Math.round(value.duration)),
        fingerprint: value.fingerprint,
      }),
    })
    if (data.status !== 'ok')
      throw new Error('AcoustID lookup unavailable; check the application key')
    const ids = new Set(
      (data.results ?? [])
        .filter(item => item.score >= 0.9)
        .flatMap(item => (item.recordings ?? []).map(row => row.id))
        .filter(isMusicBrainzId),
    )
    return ids.size === 1 ? { ...seed, recordingMbid: [...ids][0] } : seed
  }

  return { resolve, check }
}
