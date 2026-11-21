import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createHistory } from '../src/history.mjs'
import { ownerDirectory } from '../src/history/database.mjs'
import { smartQueue } from '../src/smart-queue.mjs'

const mbid = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0')
const isrc = 'USAAA0100001'
const legacyId = i => i.toString(16).padStart(32, '0')
const seed = { artist: 'A', title: 'T' }

async function temp(t) {
  const directory = await mkdtemp(join(tmpdir(), 'oboro-studio-migrate-'))
  t.after(() => rm(directory, { force: true, recursive: true }))
  return directory
}

test('Studio v1 import is owner scoped, transactional, idempotent and preserves unknown context or dates', async t => {
  const root = await temp(t),
    source = join(root, 'studio.json')
  const archive = {
    version: 1,
    records: [
      { id: legacyId(1), identity: 'a:t', artist: 'A', title: 'T', rating: 'like', ratedAt: 120 },
      { id: legacyId(2), identity: 'a:t', artist: 'A', title: 'T', rating: 'like', ratedAt: 140 },
      {
        id: legacyId(3),
        identity: 'a:other',
        artist: 'A',
        title: 'Other',
        seenAt: 301,
        ratedAt: 320,
        rating: 'known',
        track: {
          id: legacyId(3),
          artist: 'A',
          title: 'Other',
          audioUrl: 'https://secret.invalid/token',
          recordingMbid: mbid(1),
          isrc,
        },
        playback: { audioUrl: 'https://private.invalid/secret' },
        discovery: {
          foundAt: 250,
          reference: { id: 'original-reference' },
          input: {
            mode: 'track',
            fragment: { startSeconds: 4, endSeconds: 12 },
            model: 'clap',
            depth: 'deep',
            libraryIds: ['l1'],
            options: { excludeSeen: false, excludeKnown: true, diversity: 'strict' },
          },
        },
      },
      { id: 'bad id', rating: 'dislike' },
    ],
  }
  const raw = JSON.stringify(archive)
  await writeFile(source, raw)
  const history = createHistory({ directory: root, owner: 'alice', now: () => 4000000000 })
  const first = await history.importStudio(source)
  assert.equal(first.records, 3)
  assert.equal(first.skipped, 1)
  assert.equal((await history.importStudio(source)).alreadyImported, true)
  const [like] = await history.likes()
  assert.equal((await history.likes()).length, 1)
  assert.deepEqual(like.request, {})
  assert.equal(like.ratedAt, 140)
  assert.equal(like.track.id, 'studio:' + legacyId(2))
  const [search] = await history.list()
  assert.equal((await history.list()).length, 1)
  assert.equal(search.createdAt, 250)
  assert.deepEqual(search.request.fragment, { startSeconds: 4, endSeconds: 12 })
  assert.equal(search.request.referenceId, 'original-reference')
  assert.deepEqual(search.request.libraryIds, ['l1'])
  assert.equal(search.request.hideKnown, true)
  assert.ok(!JSON.stringify(search).includes('secret.invalid'))
  assert.deepEqual(await history.exclusions({ hideSeen: true }), [])
  assert.ok((await history.exclusions({ hideKnown: true })).includes('mbid:' + mbid(1)))
  await history.removeRating(like)
  await writeFile(source, raw + '\n')
  await history.importStudio(source)
  assert.equal((await history.likes()).length, 0)
  assert.deepEqual(await createHistory({ directory: root, owner: 'bob' }).list(), [])
  assert.equal(await readFile(source, 'utf8'), raw + '\n')
  await writeFile(source, '{"version":99,"records":[]}')
  await assert.rejects(history.importStudio(source), /Studio v1/)
  assert.equal((await history.list()).length, 1)
})

test('identity upgrade stays one rating across changed ids and a shared ISRC does not hide conflicting MBIDs', async t => {
  const directory = await temp(t)
  const h = createHistory({ directory, owner: 'a' })
  const record = async (id, track, rating) => {
    await h.recordSearch({ id, request: { text: id }, results: [track] })
    if (rating) await h.rate({ searchId: id, trackId: track.id, rating })
  }
  await record('s1', { ...seed, id: 'old' }, 'like')
  await record('s2', { ...seed, id: 'old', isrc, recordingMbid: mbid(1) })
  await record('s3', { ...seed, id: 'new', isrc, recordingMbid: mbid(1) }, 'known')
  assert.deepEqual(await h.likes(), [])
  await record('s4', { ...seed, id: 'other', isrc, recordingMbid: mbid(2) })
  const keys = await h.exclusions({ hideKnown: true })
  assert.ok(keys.includes('id:local:old') && keys.includes('id:local:new') && keys.includes('mbid:' + mbid(1)))
  assert.ok(!keys.includes('id:local:other') && !keys.includes('isrc:' + isrc))
  await h.removeRating({ searchId: 's1', trackId: 'old' })
  assert.deepEqual(await h.exclusions({ hideKnown: true }), [])
})

test('Oboro SQLite v1 schema upgrades existing dated ratings and aliases without guessing search context', async t => {
  const directory = await temp(t),
    root = ownerDirectory(directory, 'alice')
  await mkdir(root, { recursive: true })
  const db = new DatabaseSync(join(root, 'history.sqlite'))
  db.exec(`CREATE TABLE searches(id TEXT PRIMARY KEY, created INTEGER, request TEXT, results TEXT, vectors TEXT);
    CREATE TABLE seen(identity TEXT PRIMARY KEY, stamp INTEGER, track TEXT);
    CREATE TABLE ratings(identity TEXT PRIMARY KEY, stamp INTEGER, rating TEXT, search_id TEXT,track_id TEXT, request TEXT, track TEXT, embeddings TEXT);
    PRAGMA user_version=1;`)
  for (const [i, identity, props] of [
    [1, 'id:local:a', {}],
    [2, 'mbid:' + mbid(1), { recordingMbid: mbid(1) }],
  ]) {
    const track = { ...props, ...seed, id: 'a' }
    db.prepare('INSERT INTO ratings VALUES (?,?,?,?,?,?,?,?)').run(
      identity,
      i,
      'like',
      's' + i,
      track.id,
      '{}',
      JSON.stringify(track),
      '{}',
    )
  }
  db.close()
  const likes = await createHistory({ directory, owner: 'alice' }).likes()
  assert.equal(likes.length, 1)
  assert.equal(likes[0].ratedAt, 2)
})

test('queue uses Studio playlist IDs, genres and tag moods, alternates artists, obeys mediaFileId and labels its fallback', () => {
  const ref = {
    id: 'seed',
    artist: 'Start',
    albumId: 'start',
    tags: { mood: [{ name: 'Warm' }] },
    genres: [{ name: 'Électro' }],
  }
  const tracks = [
    { id: 'old-playlist-row', mediaFileId: 'removed', artist: 'A', title: 'Queued' },
    { id: 'pair', artist: 'B', albumId: 'b1', title: 'Shared playlist' },
    { id: 'tag', artist: 'B', albumId: 'b2', title: 'Tag', tags: { mood: ['Warm'] } },
    { id: 'electro', artist: 'X', title: 'Genre', genres: [{ name: 'Electro' }] },
    { id: 'other', artist: 'Last', title: 'Fallback', year: 2023 },
    { id: 'missing', artist: 'Bad', title: 'Missing', missing: true },
  ]
  const result = smartQueue({ reference: ref, tracks, playlistSongIds: ['pair'], queued: ['removed'] })
  assert.deepEqual(
    result.map(item => [item.track.id, item.reason]),
    [
      ['pair', 'playlist'],
      ['electro', 'genre'],
      ['tag', 'mood'],
      ['other', 'library'],
    ],
  )
})

test('changed candidate bytes with the same ID retain the saved feedback vector, and an obsolete revision has no acoustic influence', async () => {
  const { restoreFeedback } = await import('../src/search/session.mjs')
  const { trackAffinities } = await import('../src/ranking/fusion.mjs')
  const spec = { modelId: 'clap-id', revision: 'v2', embeddingVersion: '1', dimension: 2 }
  const queries = new Map([['clap', spec]])
  const candidates = [
    { id: 'reused', artist: 'New artist' },
    { id: 'similar', artist: 'Other artist' },
  ]
  const vectors = new Map([
    ['reused', { clap: { values: [0, 1], version: 'clap-id@v2:1' } }],
    ['similar', { clap: { values: [1, 0], version: 'clap-id@v2:1' } }],
  ])
  const feedback = revision =>
    restoreFeedback(
      [
        {
          id: 'reused',
          artist: 'Historical artist',
          rating: 'like',
          embeddings: { clap: { ...spec, revision, vector: [1, 0] } },
        },
      ],
      queries,
    )
  assert.deepEqual([...trackAffinities(candidates, feedback('v2'), vectors, ['clap']).values()], [0, 1])
  assert.deepEqual([...trackAffinities(candidates, feedback('v1'), vectors, ['clap']).values()], [0, 0])
  assert.deepEqual(vectors.get('reused').clap.values, [0, 1])
})

test('an interrupted Studio import rolls back all rows and succeeds on retry', async t => {
  const directory = await temp(t)
  const source = join(directory, 'studio.json')
  const history = createHistory({ directory, owner: 'alice' })
  await history.list()
  const db = new DatabaseSync(join(ownerDirectory(directory, 'alice'), 'history.sqlite'))
  t.after(() => db.close())
  const denied = 'studio:' + legacyId(2)
  db.exec(
    `CREATE TRIGGER simulate_failed_write BEFORE INSERT ON ratings WHEN NEW.track_id='${denied}' BEGIN SELECT RAISE(ABORT, 'disk write failed'); END`,
  )
  await writeFile(
    source,
    JSON.stringify({
      version: 1,
      records: [1, 2].map(i => ({
        id: legacyId(i),
        identity: 'A:' + i,
        artist: 'A',
        title: 'Song ' + i,
        seenAt: 1,
        rating: 'like',
        ratedAt: i,
      })),
    }),
  )
  await assert.rejects(history.importStudio(source), /disk write failed/)
  for (const table of ['ratings', 'seen', 'recording_aliases', 'studio_imports'])
    assert.equal(db.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0)
  db.exec('DROP TRIGGER simulate_failed_write')
  assert.equal((await history.importStudio(source)).ratings, 2)
  assert.equal((await history.likes()).length, 2)
})

test('evicting old seen tracks and searches leaves their liked snapshot available', async t => {
  const directory = await temp(t)
  const h = createHistory({ directory, owner: 'alice', now: () => 10000 })
  await h.recordSearch({
    id: 'liked-search',
    request: { text: 'original' },
    results: [{ ...seed, id: 'liked' }],
  })
  await h.rate({ searchId: 'liked-search', trackId: 'liked', rating: 'like' })
  const db = new DatabaseSync(join(ownerDirectory(directory, 'alice'), 'history.sqlite'))
  db.exec(`WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<5000)
    INSERT INTO seen SELECT 'seen-'||x,10000+x,'{}' FROM n;
    WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<200)
    INSERT INTO searches SELECT 'search-'||x,10000+x,'{}','[]','{}' FROM n;`)
  db.close()
  await h.recordSearch({ id: 'trigger-retention', request: {}, results: [] })
  assert.ok(!(await h.list()).some(s => s.id === 'liked-search'))
  const [like] = await h.likes()
  assert.equal(like.trackId, 'liked')
  assert.deepEqual(like.request, { text: 'original' })
  await h.removeRating(like)
  assert.deepEqual(await h.likes(), [])
})

test('a late rating targets the displayed recording after a provider reuses its ID', async t => {
  const directory = await temp(t)
  const h = createHistory({ directory, owner: 'a' })
  const show = (id, data) =>
    h.recordSearch({ id, request: { text: id }, results: [{ ...seed, id: 'reused', ...data }] })
  await show('before-tagging', {})
  await show('original', { isrc })
  await show('alternate', { isrc: 'USBBB0100002' })
  await show('ambiguous', {})
  await h.rate({ searchId: 'before-tagging', trackId: 'reused', rating: 'known' })
  assert.deepEqual(await h.exclusions({ hideKnown: true }), ['isrc:' + isrc])
  await h.rate({ searchId: 'alternate', trackId: 'reused', rating: 'like' })
  assert.equal((await h.likes())[0].searchId, 'alternate')
  await h.removeRating({ searchId: 'before-tagging', trackId: 'reused' })
  assert.equal((await h.likes()).length, 1)
})
