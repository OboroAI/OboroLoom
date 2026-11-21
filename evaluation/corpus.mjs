// Deterministic DSP fixture for measuring the search pipeline without downloading weights.
import { createHash } from 'node:crypto'

const pitches = [220, 330, 440]
const sampleRate = 32000
const spec = { id: 'oboro-fixture/goertzel', revision: '1', embeddingVersion: 'three-tone-v1' }

function tone(first, second = first) {
  const count = 4 * sampleRate
  const wav = Buffer.alloc(44 + count * 2)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(sampleRate, 24)
  wav.writeUInt32LE(2 * sampleRate, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(count * 2, 40)
  for (let i = 0; i < count; i++) {
    const pitch = i < count / 2 ? first : second
    wav.writeInt16LE(Math.round(16000 * Math.sin(2 * Math.PI * pitch * i / sampleRate)), 44 + 2 * i)
  }
  return wav
}

function spectralEnergy(audio) {
  return pitches.map(pitch => {
    const coefficient = 2 * Math.cos(2 * Math.PI * pitch / sampleRate)
    let a = 0, b = 0
    for (let i = 44; i < audio.length; i += 2) {
      const next = coefficient * a - b + audio.readInt16LE(i) / 32768
      b = a
      a = next
    }
    return Math.sqrt(Math.max(0, a * a + b * b - coefficient * a * b))
  })
}

export const cases = [
  ['catalog', { text: 'low' }], ['text', { text: 'low tone' }],
  ['reference', { referenceId: 'duet' }],
  ['fragment', { referenceId: 'duet', fragment: { startSeconds: 2, endSeconds: 4 } }],
]

export function corpus() {
  const records = ['duet', 'low', 'middle', 'high'].map((id, i) => ({
    id, artist: ['Pair', 'One', 'Two', 'Three'][i], title: id, album: 'Signals', duration: 4, file: id,
  }))
  const audio = new Map([['duet', tone(220, 440)], ['low', tone(220)], ['middle', tone(330)], ['high', tone(440)]])
  let calls = 0
  function vector(embedding, extra) {
    calls++
    return { model: 'fixture', modelId: spec.id, revision: spec.revision,
      embeddingVersion: spec.embeddingVersion, dimension: 3, embedding, ...extra }
  }
  const analyzer = {
    health: () => ({ models: { fixture: spec } }),
    embedText: text => vector([1, 0, 0], { normalizedText: text }),
    embedAudio(bytes) {
      const duration = (bytes.length - 44) / (sampleRate * 2)
      return vector(spectralEnergy(bytes), {
        audioSha256: createHash('sha256').update(bytes).digest('hex'),
        analysis: { sourceDurationSeconds: duration, analyzedDurationSeconds: duration,
          segments: [{ startSeconds: 0, durationSeconds: duration }] },
      })
    },
  }
  return { records, audio, analyzer, count: () => calls }
}
