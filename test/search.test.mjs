import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { createDiscoveryProviders } from '../src/providers/index.mjs'
import { createSearch } from '../src/search.mjs'
import { createWorkerClient } from '../src/worker-client.mjs'

const embedding = (model, extra = {}) => ({
  model, modelId: 'example-model', revision: 'example-revision', embeddingVersion: '1',
  dimension: 2, embedding: [1, 0], ...extra,
})
const sha = audio => createHash('sha256').update(audio).digest('hex')

test('retrieval and acoustic ranking work without a media server or saved user state', async () => {
  const validAudio = Buffer.from('synthetic-audio-fixture')
  const invalidAudio = Buffer.from('another-synthetic-fixture')
  const recordedTags = []
  const listenbrainz = {
    status: () => ({ id: 'listenbrainz' }),
    search: async ({ genres }) => {
      recordedTags.push(...genres)
      return { warnings: [], tracks: ['catalog', 'bad-audio', 'analyzed', 'excluded'].map((id, i) => ({
        recordingMbid: id, title: id, artist: `Example Artist ${i}`,
        catalogRanks: { 'listenbrainz-tag:ambient': i + 1 },
      })) }
    },
  }
  const worker = {
    health: async () => ({ version: 3, models: { clap: { enabled: true } } }),
    embedText: async (text, model) => embedding(model, { normalizedText: text }),
    embedAudio: async (audio, model) => embedding(model, {
      audioSha256: sha(validAudio),
      analysis: { segments: [{ startSeconds: 0 }], sourceDurationSeconds: 1, analyzedDurationSeconds: 1 },
    }),
  }
  const providers = createDiscoveryProviders({ listenbrainz })
  const search = createSearch({
    worker, providers, profileEnabled: false,
    getCandidateAudio: async track => ({ 'bad-audio': invalidAudio, analyzed: validAudio })[track.id],
  })
  const result = await search({ text: 'ambient textures', depth: 'fast', excludeIdentities: ['exampleartist3:excluded'] })
  assert.deepEqual(recordedTags, ['ambient'])
  assert.deepEqual(result.results.map(track => [track.id, track.matchType, track.score]), [
    ['analyzed', 'audio', 1], ['catalog', 'catalog', null], ['bad-audio', 'catalog', null],
  ])
  assert.equal(result.stats.failedCount, 1)
  assert.equal(result.stats.analyzedCount, 1)
  assert.ok(result.results.every(track => !Object.hasOwn(track, 'embedding')))
})

test('worker client sends credentials only to its configured local origin', async () => {
  const token = randomBytes(32).toString('base64url')
  assert.throws(() => createWorkerClient({ token, origin: 'https://example.invalid' }), /localhost/)
  const client = createWorkerClient({
    token,
    fetchImpl: async (url, options) => {
      assert.equal(url.hostname, 'localhost')
      assert.equal(url.pathname, '/embed/text')
      assert.equal(options.headers.Authorization, `Bearer ${token}`)
      assert.equal(options.redirect, 'error')
      assert.deepEqual(JSON.parse(options.body), { text: 'synthetic query', model: 'music-clap' })
      return Response.json(embedding('music-clap'))
    },
  })
  assert.equal((await client.embedText('synthetic query', 'music-clap')).model, 'music-clap')
})
