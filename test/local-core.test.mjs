import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { combineProviders, createLocalTracks, createSearch, rankRecordings } from 'music-core'
import { createLocalAnalyzer } from 'music-core/local-analyzer'

test('the local catalog can search metadata with networking disabled and no analyzer', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected HTTP request'))
  const tracks = createLocalTracks([
    { id: '1', artist: 'Noé', title: 'Brume', genre: 'ambient', file: 'unavailable.wav' },
    { id: '2', artist: 'Isa', title: 'Lueur', genre: 'ambient' },
    { id: '3', artist: 'Ren', title: 'Steps', genre: 'jazz' },
  ])

  const search = createSearch({ tracks })
  const byText = await search({ text: 'noe' })
  assert.deepEqual(byText.results.map(({ id, matchType, score }) => [id, matchType, score]), [['1', 'catalog', null]])

  assert.deepEqual((await search({ referenceId: '1' })).results.map(({ id }) => id), ['2'])
  assert.equal(fetch.mock.callCount(), 0)
})

test('online results keep the playable local ID through aliases outside the text matches', async () => {
  const recordingMbid = '8f3471b5-7e6a-48da-86a9-c1c07a0f47ae'
  const isrc = 'GBABC2000001'
  const tracks = createLocalTracks([
    { id: 'download', artist: 'Local Credit', title: 'Echo', isrc, file: 'echo.wav' },
    { id: 'tagged', artist: 'Archive Credit', title: 'Echo', isrc, recordingMbid },
  ])
  const online = { search: () => ({ tracks: [{
    id: recordingMbid, artist: 'Online Credit', title: 'Echo', recordingMbid,
    url: `https://musicbrainz.org/recording/${recordingMbid}`,
  }] }) }

  assert.deepEqual(tracks.search({ query: 'ambient' }).tracks, [])
  const search = createSearch({ tracks, providers: combineProviders({ local: tracks, online }) })
  const { results } = await search({ text: 'ambient' })

  assert.deepEqual(results.map(({ id, artist }) => [id, artist]), [['download', 'Local Credit']])
  assert.equal(results[0].recordingMbid, recordingMbid)
  assert.equal(results[0].catalogRanks.local, undefined)
})

test('an unreturned local version prevents an ambiguous online match', async () => {
  const recordingMbid = '8f3471b5-7e6a-48da-86a9-c1c07a0f47ae'
  const tracks = createLocalTracks([
    { id: 'studio', artist: 'Artist', title: 'Echo', genre: 'ambient', duration: 150 },
    { id: 'live', artist: 'Artist', title: 'Echo', duration: 215 },
  ])
  const online = { search: () => ({ tracks: [{ id: recordingMbid, artist: 'Artist', title: 'Echo', recordingMbid }] }) }
  const search = createSearch({ tracks, providers: combineProviders({ local: tracks, online }) })

  const { results } = await search({ text: 'ambient' })

  assert.deepEqual(results.map(({ id }) => id), ['studio', recordingMbid])
})

test('analysis reads files relative to the collection and passes validated candidates to the ranker', async t => {
  const root = await mkdtemp(join(tmpdir(), 'oboro 音楽 '))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'audio'))
  await writeFile(join(root, 'audio', 'seed.wav'), 'reference bytes')
  await writeFile(join(root, 'audio', 'match.wav'), 'candidate bytes')

  const recordingMbid = '8f3471b5-7e6a-48da-86a9-c1c07a0f47ae'
  const tracks = createLocalTracks([
    { id: 'seed', artist: 'Seed', title: 'Intro', duration: 10, file: 'audio/seed.wav' },
    { id: 'match', artist: 'Match', title: 'Echo', file: 'audio/match.wav', recordingMbid },
    { id: 'catalog', artist: 'Catalog', title: 'Silence' },
  ], { root })
  const providers = combineProviders({
    local: tracks,
    online: { search: () => ({ tracks: [{
      id: recordingMbid, artist: 'Match & Guests', title: 'Echo', recordingMbid,
      candidateSources: ['listenbrainz-artist'], catalogRanks: { 'listenbrainz-artist': 1 },
    }] }) },
  })

  const analyzed = []
  const analyzer = {
    embedText() { assert.fail('Expected an audio search') },

    makeFragment(bytes, interval) {
      assert.equal(bytes.toString(), 'reference bytes')
      assert.deepEqual(interval, { startSeconds: 1, endSeconds: 3 })

      return Buffer.from('selected reference bytes')
    },

    async embedAudio(bytes, model) {
      analyzed.push(bytes.toString())

      return {
        model, modelId: 'fixture', revision: '1', embeddingVersion: '1',
        dimension: 2, embedding: [1, 0], audioSha256: createHash('sha256').update(bytes).digest('hex'),
        analysis: { segments: [{ startSeconds: 0 }], sourceDurationSeconds: 2, analyzedDurationSeconds: 2 },
      }
    },
  }

  const rank = t.mock.fn(rankRecordings)
  const search = createSearch({
    tracks, providers, analyzer, rank, profileEnabled: false,
    getCandidateAudio: tracks.readAudio,
  })

  const result = await search({
    referenceId: 'seed', fragment: { startSeconds: 1, endSeconds: 3 }, model: 'fixture', depth: 'fast',
  })

  assert.deepEqual(analyzed, ['selected reference bytes', 'candidate bytes'])
  assert.deepEqual(result.results.map(({ id, matchType, score }) => [id, matchType, score]), [
    ['match', 'audio', 1], ['catalog', 'catalog', null],
  ])
  assert.deepEqual(result.results[0].candidateSources, ['local', 'listenbrainz-artist'])
  assert.equal(result.results[0].catalogRanks['listenbrainz-artist'], 1)
  assert.equal(result.stats.analyzedCount, 1)
  assert.equal(rank.mock.callCount(), 1)
  assert.ok(rank.mock.calls[0].arguments[1].vectors.has('match'))
})

test('the Python analyzer starts over pipes and handles consecutive binary and text requests', async t => {
  const analyzer = createLocalAnalyzer()
  t.after(() => analyzer.close())

  let health
  try {
    health = await analyzer.health()
  } catch (error) {
    if (!process.env.OBORO_PYTHON && error.code === 'ENOENT') return t.skip('Python is unavailable')
    throw error
  }
  assert.equal(health.models.clap.state, 'unloaded')

  const controller = new AbortController()
  const requests = [
    assert.rejects(analyzer.embedAudio(Buffer.from([0, 10, 255]), 'unknown'), { code: 'invalid_model' }),
    assert.rejects(analyzer.embedText('日本語'), { code: 'unsupported_language' }),
    assert.rejects(analyzer.health({ signal: controller.signal }), { name: 'AbortError' }),
  ]
  controller.abort()
  await Promise.all(requests)

  assert.equal((await analyzer.health()).models.clap.state, 'unloaded')

  await analyzer.close()
  await assert.rejects(analyzer.health(), /closed/)
})
