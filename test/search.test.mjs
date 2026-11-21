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

test('the standalone ListenBrainz adapter excludes a seed using unambiguous metadata', async () => {
  const seed = { artist: 'Aster', title: 'Night Tide', duration: 180 }
  const listenbrainz = {
    status: () => ({ id: 'listenbrainz' }),
    search: async () => ({ warnings: [], tracks: [{
      ...seed,
      recordingMbid: '00000000-0000-0000-0000-000000000001',
      catalogRanks: { 'listenbrainz-tag:ambient': 1 },
    }] }),
  }

  const { tracks } = await createDiscoveryProviders({ listenbrainz }).search({ seed, query: 'ambient' })

  assert.deepEqual(tracks, [])
})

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

test('only successful acoustic matches use the analysis budget', async () => {
  const tracks = Array.from({ length: 30 }, (_, index) => ({
    id: String(index), artist: `Artist ${index}`, title: 'Track',
  }))
  const audio = Buffer.from('candidate audio')
  const inspected = []

  const search = createSearch({
    providers: { search: async () => ({ tracks }) },
    analyzer: {
      embedText: async (text, model) => embedding(model),
      embedAudio: async (bytes, model) => embedding(model, {
        audioSha256: sha(bytes),
        analysis: { segments: [{ startSeconds: 0 }], sourceDurationSeconds: 1, analyzedDurationSeconds: 1 },
      }),
    },
    async getCandidateAudio(track) {
      inspected.push(track.id)
      if (track.id === '0') return null
      if (track.id === '1') throw new Error('Audio file is unavailable')

      return audio
    },
    profileEnabled: false,
  })

  const { stats, warnings } = await search({ text: 'synthetic query', depth: 'fast' })

  assert.equal(stats.candidateCount, tracks.length)
  assert.equal(stats.failedCount, 1)
  assert.equal(stats.analyzedCount, stats.budget.analyze)
  assert.deepEqual(inspected, tracks.slice(0, stats.budget.analyze + 2).map(track => track.id))
  assert.deepEqual(warnings, ['Audio analysis failed for 1 candidate(s).'])
})

test('a reference excludes the same recording across credits and keeps a distinct version', async () => {
  const recordingMbid = '00000000-0000-0000-0000-000000000001'
  const versionMbid = '00000000-0000-0000-0000-000000000002'
  const reference = { id: 'reference', artist: 'Artist', title: 'Track', duration: 183, recordingMbid }

  const search = createSearch({ providers: { search: () => ({ tracks: [
    { id: 'reference-copy', artist: 'Artist feat. Guest', title: 'Track', recordingMbid },
    { id: 'other-version', artist: 'Artist', title: 'Track', duration: 183, recordingMbid: versionMbid },
    { id: 'other-version-copy', artist: 'Alternate Credit', title: 'Track', recordingMbid: versionMbid },
  ] }) } })

  const { results, stats } = await search({ reference })

  assert.deepEqual(results.map(track => track.id), ['other-version'])
  assert.equal(stats.candidateCount, 1)
})

test('an ambiguous reference does not exclude several identified versions of the same title', async () => {
  const reference = { id: 'reference', artist: 'Artist', title: 'Track' }
  const studio = {
    ...reference, id: 'studio', recordingMbid: '00000000-0000-0000-0000-000000000001', duration: 150,
  }
  const live = {
    ...reference, id: 'live', recordingMbid: '00000000-0000-0000-0000-000000000002', duration: 215,
  }
  const search = createSearch({ providers: { search: () => ({ tracks: [studio, reference, live] }) } })

  const { results } = await search({ reference })

  assert.deepEqual(results.map(track => track.id), ['studio', 'live'])
})

test('canceling candidate analysis propagates the abort reason before ranking', async () => {
  const controller = new AbortController()
  const reason = new Error('Search canceled')

  const search = createSearch({
    providers: { search: async () => ({ tracks: [{ id: 'track', artist: 'Artist', title: 'Track' }] }) },
    analyzer: {
      embedText: async (text, model) => embedding(model),
      async embedAudio() { assert.fail('Canceled candidate should not be embedded') },
    },
    async getCandidateAudio(track, { signal }) {
      controller.abort(reason)
      signal.throwIfAborted()
    },
    rank() { assert.fail('Canceled search should not be ranked') },
    profileEnabled: false,
  })

  await assert.rejects(search({ text: 'synthetic query', signal: controller.signal }), error => error === reason)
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
