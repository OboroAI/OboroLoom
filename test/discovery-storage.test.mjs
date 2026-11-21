import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createLocalTracks } from '../src/local-tracks.mjs'
import { createSearch } from '../src/search.mjs'
import { buildVectorIndex, createVectorIndex } from '../src/library/vector-index.mjs'
import { importLibrary } from '../src/library/import.mjs'
import { createEmbeddingCache } from '../src/search/embedding-cache.mjs'
import { evaluateDiscovery } from '../evaluation/metrics.mjs'
import { corpus } from '../evaluation/corpus.mjs'

async function workspace(t) {
  const path = await mkdtemp(join(tmpdir(), 'oboro-storage-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  return path
}

function modelFixture() {
  const spec = { id: 'fixture', embeddingVersion: 'v1', revision: '1' }
  const calls = []
  const analyzer = {
    health: () => ({ models: { fixture: spec } }),
    makeFragment(bytes, { startSeconds }) { return Buffer.concat([bytes, Buffer.from(String(startSeconds))]) },
    embedText(text, model) { return { ...vector(model), normalizedText: text } },
    embedAudio(bytes, model) {
      calls.push(bytes.toString())
      const embedding = bytes[0] === 1 ? [1, 0] : [0, 1]
      return { ...vector(model), embedding, audioSha256: createHash('sha256').update(bytes).digest('hex'),
        segmentEmbeddings: [{ startSeconds: 0, durationSeconds: 1, embedding }],
        analysis: { sourceDurationSeconds: 1, analyzedDurationSeconds: 1, segments: [{ startSeconds: 0, durationSeconds: 1 }] } }
    },
  }
  function vector(model) {
    return { model, modelId: spec.id, revision: spec.revision, embeddingVersion: spec.embeddingVersion, embedding: [1, 0], dimension: 2 }
  }
  return { spec, calls, analyzer }
}

test('cache survives reopening, rejects corruption and invalidates changed bytes, revision, version and fragments', async t => {
  const cacheDirectory = await workspace(t), fixture = modelFixture()
  const tracks = createLocalTracks([{ id: 'r', title: 'Ref', artist: 'A' }])
  let bytes = Buffer.from('A')
  tracks.readAudio = () => bytes
  const run = params => createSearch({ tracks, analyzer: fixture.analyzer, profileEnabled: false, cacheDirectory })({
    model: 'fixture', referenceId: 'r', ...params,
  })
  await run()
  assert.equal((await run()).stats.cacheHits, 1)
  const [entry] = await readdir(cacheDirectory)
  await writeFile(join(cacheDirectory, entry), '{')
  await run()
  bytes = Buffer.from('B')
  await run()
  fixture.spec.revision = '2'
  await run()
  fixture.spec.embeddingVersion = 'v2'
  await run()
  await run({ fragment: { startSeconds: 0, endSeconds: 1 } })
  await run({ fragment: { startSeconds: 1, endSeconds: 2 } })
  assert.deepEqual(fixture.calls, ['A', 'A', 'B', 'B', 'B', 'B0', 'B1'])
})

test('aborted inference does not become a cache hit and error and source statistics are stable', async t => {
  const cacheDirectory = await workspace(t), fixture = modelFixture()
  const controller = new AbortController()
  const original = fixture.analyzer.embedAudio
  fixture.analyzer.embedAudio = (...args) => { const value = original(...args); controller.abort(); return value }
  const tracks = createLocalTracks([{ id: 'track', artist: 'Artist', title: 'Track' }])
  tracks.readAudio = () => Buffer.from([1])
  const search = createSearch({ tracks, analyzer: fixture.analyzer, profileEnabled: false, cacheDirectory })
  await assert.rejects(search({ text: 'track', model: 'fixture', signal: controller.signal }), { name: 'AbortError' })
  fixture.analyzer.embedAudio = original
  const progress = []
  const { stats } = await search({ text: 'track', model: 'fixture', onProgress: event => progress.push(event) })
  assert.equal(stats.cacheHits, 0)
  assert.deepEqual([...new Set(progress.map(event => event.stage))], ['preparing','candidates','analysis','ranking'])
  assert.equal(progress.at(-1).completed, 1)
  assert.equal(stats.bySource.local, 1)
})

test('cache ignores forged entry keys, invalid vector dimensions and prunes its own files', async t => {
  const directory = await workspace(t)
  const cache = createEmbeddingCache({ directory, maxBytes: 300 })
  await writeFile(join(directory, 'keep.txt'), 'untouched')
  for (let i = 0; i < 10; i++) await cache.put(['k', i], 'abc'.repeat(40))
  const files = await readdir(directory)
  assert.ok(files.length <= 3)
  assert.ok(files.includes('keep.txt'))
  const [entry] = files.filter(name => name.endsWith('.json'))
  const path = join(directory, entry)
  const saved = JSON.parse(await readFile(path))
  await writeFile(path, JSON.stringify({ ...saved, key: ['wrong'] }))
  assert.equal(await cache.get(saved.key, x => x), undefined)
})

test('exact index retrieves a weak metadata match beyond shortlist and cleans deleted or changed files', async t => {
  const root = await workspace(t), fixture = modelFixture(), directory = join(root, 'index')
  const records = Array.from({ length: 80 }, (_, i) => ({ id: String(i), title: i === 79 ? 'Snow' : 'Signal',
    artist: 'A' + i, file: String(i) }))
  await Promise.all(records.map((r, i) => writeFile(join(root, r.file), Buffer.from([i === 79 ? 1 : 2]))))
  const tracks = createLocalTracks(records, { root })
  const cacheDirectory = join(root, 'cache')
  const options = { tracks, analyzer: fixture.analyzer, model: 'fixture', directory, cacheDirectory }
  const search = idx => createSearch({ ...options, profileEnabled: false, vectorIndex: idx })({ model: 'fixture', text: 'Signal', depth: 'fast' })
  assert.ok(!(await search()).results.some(r => r.id === '79'))
  assert.equal((await buildVectorIndex(options)).indexed, 80)
  const index = createVectorIndex(directory)
  const result = await search(index)
  assert.equal(result.results[0].id, '79')
  assert.deepEqual(result.stats.indexCoverage, { indexed: 80, total: 80 })
  assert.equal((await buildVectorIndex(options)).unchanged, 80)
  await writeFile(join(root, '79'), Buffer.from([2]))
  await rm(join(root, '78'))
  assert.equal((await index.entries(tracks, 'fixture')).length, 78)
  const refreshed = await buildVectorIndex(options)
  assert.equal(refreshed.failed, 1)
  assert.equal(refreshed.unchanged, 78)
  fixture.spec.embeddingVersion = 'different'
  assert.equal((await search(index)).stats.indexCoverage.indexed, 0)
  const controller = new AbortController()
  await assert.rejects(buildVectorIndex({ ...options, signal: controller.signal, onProgress: () => controller.abort() }), { name: 'AbortError' })
  assert.equal((await index.entries(tracks, 'fixture')).length, 79)
})

test('folder import preserves IDs on renames, updates tags and removes disappeared files while keeping manual rows', async t => {
  const root = await workspace(t), source = join(root, 'music'), target = join(root, 'library.json')
  await mkdir(source)
  const fixture = corpus()
  await writeFile(join(source, 'Brume.wav'), fixture.audio.get('low'))
  await writeFile(target, JSON.stringify([{ id: 'manual', title: 'Manual', artist: 'Example' }]))
  const initial = await importLibrary(source, target)
  assert.equal(initial.added, 1)
  assert.equal(initial.tracks[0].duration, 4)
  const repeat = await importLibrary(source, target)
  assert.equal(repeat.updated + repeat.removed + repeat.added, 0)
  await rename(join(source, 'Brume.wav'), join(source, 'Ночь.wav'))
  const moved = await importLibrary(source, target)
  assert.equal(moved.tracks[0].id, initial.tracks[0].id)
  assert.equal(moved.tracks[0].title, 'Ночь')
  await rm(join(source, 'Ночь.wav'))
  const gone = await importLibrary(source, target)
  assert.equal(gone.removed, 1)
  assert.deepEqual(gone.tracks.map(r => r.id), ['manual'])
})

test('library categories, multiword prefixes, dotted names, accents, Cyrillic and recording MBIDs', () => {
  const id = '89ad4ac2-855f-4dcb-9aa0-bd791dff61b3'
  const tracks = createLocalTracks([
    { id:'1', title:'Café', artist:'R.E.M.', album:'Первая волна', recordingMbid:id },
    { id:'2', title:'Brume', artist:'R.E.M.', album:'Café' },
    { id:'3', title:'Осенний дождь', artist:'Земфира', album:'Север' },
  ])
  const browse = (query, kind='track') => tracks.browse({ query, kind })
  assert.deepEqual(browse('cafe').map(r => r.id), ['1','2'])
  assert.deepEqual(browse('nonexistent song title'), [])
  assert.equal(browse('рем').length, 0)
  assert.equal(browse('rem', 'artist')[0].count, 2)
  assert.equal(browse('пер вол', 'album')[0].title, 'Первая волна')
  assert.equal(browse('осен дожд')[0].id, '3')
  assert.equal(browse(id)[0].id, '1')
  assert.deepEqual(browse('').map(r => r.id), ['1','2','3'])
})

test('shared pools keep unassessed relevance unknown and only pair queries with judgments', () => {
  const ranking = [{ id:'a', artist:'A', album:'LP', matchType:'audio' }]
  const data = { version:1, queries:['q','unknown'], runs:{ old:{q:ranking,unknown:ranking}, new:{q:ranking,unknown:ranking} },
    judgments:{ q:{complete:true,grades:{a:3, b:0}} } }
  const result = evaluateDiscovery(data, { ks:[2] })
  const [known, unknown] = result.runs.new.at[2]
  assert.deepEqual([known.precision,known.recall,known.ndcg], [.5,1,1])
  assert.equal(unknown.precision, null)
  assert.deepEqual(result.comparisons[0].metrics.precision.queryIds, ['q'])
})

test('a live writer excludes another process; abrupt process death releases the catalog lock', async t => {
  const { spawn } = await import('node:child_process')
  const { once } = await import('node:events')
  const { withWriter } = await import('../src/storage/lock.mjs')
  const target = join(await workspace(t), 'catalog.json')
  const module = new URL('../src/storage/lock.mjs', import.meta.url).href
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import { withWriter } from ${JSON.stringify(module)};
    await withWriter(process.argv[1], async () => {
      console.log('locked');
      await new Promise(() => setInterval(() => {}, 60000));
    });
  `, target], { stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(() => child.kill())
  const closed = once(child, 'close')
  await Promise.race([once(child.stdout, 'data'), closed.then(() => { throw new Error('Lock holder exited early') })])
  await assert.rejects(withWriter(target, () => assert.fail('Catalog was not locked')), /being edited/)
  child.kill('SIGKILL')
  await closed
  await withWriter(target, () => writeFile(target, '[]'))
  assert.equal(await readFile(target, 'utf8'), '[]')
})
