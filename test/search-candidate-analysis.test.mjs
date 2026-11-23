import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { createSearch } from '../src/search.mjs'
import { sourceWindows } from '../src/library/file-audio.mjs'

function analyzerFor(embed) {
  return {
    embedText: async (_text, model) => vector(model),
    embedAudio: async (bytes, model) => ({
      ...vector(model),
      audioSha256: createHash('sha256').update(bytes).digest('hex'),
      analysis: {
        segments: [{ startSeconds: 0, durationSeconds: 2 }],
        sourceDurationSeconds: 2,
        analyzedDurationSeconds: 2,
      },
      ...embed?.(bytes, model),
    }),
  }
}

function vector(model) {
  return {
    model,
    modelId: model,
    revision: 'fixture',
    embeddingVersion: '1',
    dimension: 2,
    embedding: [1, 0],
  }
}

test('sampled candidate results retain original source windows and hide feedback vectors in JSON', async () => {
  const audio = Buffer.from('sampled candidate')
  const windows = [{ startSeconds: 30, durationSeconds: 2 }]
  audio[sourceWindows] = { windows, duration: 180 }
  const search = createSearch({
    analyzer: analyzerFor(),
    providers: {
      search: () => ({ tracks: [{ id: 'a', artist: 'A', title: 'Track' }] }),
    },
    getCandidateAudio: () => audio,
    profileEnabled: false,
  })

  const result = await search({ text: 'ambient', model: 'clap' })

  assert.deepEqual(result.results[0].analysis, {
    segments: windows,
    sourceDurationSeconds: 180,
    analyzedDurationSeconds: 2,
  })
  assert.equal(result.results[0].matchType, 'audio')
  assert.deepEqual(result.feedbackVectors.get('a').clap.vector, [1, 0])
  assert.equal(JSON.parse(JSON.stringify(result)).feedbackVectors, undefined)
})

test('a failed Hybrid branch leaves a catalog match without partial feedback vectors', async () => {
  const reference = Buffer.from('reference')
  const search = createSearch({
    analyzer: analyzerFor((bytes, model) => {
      if (bytes.toString() === 'candidate' && model === 'mert')
        throw new Error('MERT inference failed')
    }),
    providers: {
      search: () => ({ tracks: [{ id: 'a', artist: 'A', title: 'Track' }] }),
    },
    getCandidateAudio: () => Buffer.from('candidate'),
    profileEnabled: false,
  })

  const result = await search({ audio: reference, model: 'hybrid' })

  assert.equal(result.results[0].matchType, 'catalog')
  assert.equal(result.results[0].score, null)
  assert.equal(result.results[0].similarities, undefined)
  assert.equal(result.feedbackVectors.has('a'), false)
  assert.equal(result.stats.analyzedCount, 0)
  assert.equal(result.stats.failedCount, 1)
  assert.deepEqual(result.warnings, [
    'Audio analysis failed for 1 candidate(s).',
  ])
})

test('instrumental filtering excludes unknown vocals after candidate analysis fails', async () => {
  const search = createSearch({
    analyzer: analyzerFor(() => {
      throw new Error('Audio unavailable')
    }),
    providers: {
      search: () => ({ tracks: [{ id: 'a', artist: 'A', title: 'Track' }] }),
    },
    getCandidateAudio: () => Buffer.from('candidate'),
    profileEnabled: false,
  })

  const result = await search({
    text: 'ambient',
    preferences: { vocals: 'instrumental' },
  })

  assert.deepEqual(result.results, [])
  assert.equal(result.stats.failedCount, 1)
  assert.equal(result.stats.unknownVocals, 1)
  assert.equal(result.warnings.length, 2)
})
