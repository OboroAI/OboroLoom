import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { makeFragment, makeWaveform } from '../src/audio.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')

test('FFmpeg waveform represents real amplitude and exact fractional crops contain only selected audio', async t => {
  try {
    await new Promise((resolve, reject) => execFile(process.env.OBORO_FFMPEG || 'ffmpeg', ['-version'], error => error ? reject(error) : resolve()))
  } catch (error) { if (error.code === 'ENOENT') return t.skip('FFmpeg is unavailable'); throw error }

  const rate = 8000, samples = 4 * rate, wav = Buffer.alloc(44 + samples * 2)
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34)
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40)

  for (let sample = 0; sample < samples; sample++) {
    const loud = sample >= 2 * rate
    wav.writeInt16LE(Math.round(Math.sin(2 * Math.PI * (loud ? 880 : 220) * sample / rate) * (loud ? 16000 : 2000)), 44 + sample * 2)
  }

  const waveform = await makeWaveform(wav)
  assert.equal(waveform.duration, 4); assert.equal(waveform.peaks.length, 1536)
  assert.ok(waveform.peaks.every(peak => Number.isFinite(peak) && peak >= 0 && peak <= 1))
  assert.ok(Math.max(...waveform.peaks.slice(0, 700)) < 0.07)
  assert.ok(Math.min(...waveform.peaks.slice(800)) > 0.45)

  const metadataBounded = await makeWaveform(wav, undefined, 3.9)
  assert.equal(metadataBounded.duration, 3.9, 'MP3 padding beyond the metadata duration must not be selectable')
  const audioBounded = await makeWaveform(wav, undefined, 4.1)
  assert.equal(audioBounded.duration, 4, 'short audio cannot extend to an optimistic metadata duration')

  const first = await makeFragment(wav, { startSeconds: 0.25, endSeconds: 1.5 })
  const second = await makeFragment(wav, { startSeconds: 2.25, endSeconds: 3.5 })

  const frequency = bytes => {
    const count = bytes.readUInt32LE(40) / 2, sampleRate = bytes.readUInt32LE(24)
    let crossings = 0
    for (let sample = 1; sample < count; sample++) if (bytes.readInt16LE(44 + (sample - 1) * 2) <= 0 && bytes.readInt16LE(44 + sample * 2) > 0) crossings++

    return crossings / (count / sampleRate)
  }

  for (const crop of [first, second]) assert.equal(crop.readUInt32LE(40) / (crop.readUInt32LE(24) * 2), 1.25)
  assert.ok(Math.abs(frequency(first) - 220) < 1)
  assert.ok(Math.abs(frequency(second) - 880) < 1)
  assert.notEqual(sha(first), sha(second))

  await assert.rejects(makeFragment(wav, { startSeconds: 3, endSeconds: 5 }), { status: 400 })

  const controller = new AbortController(); controller.abort()
  await assert.rejects(makeFragment(wav, { startSeconds: 0, endSeconds: 1 }, controller.signal), { name: 'AbortError' })
})
