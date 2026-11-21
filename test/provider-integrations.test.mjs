import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { createProviderSuite } from '../src/providers/configuration.mjs'
import { createCandidateExclusion } from '../src/providers/exclusions.mjs'
import { createListenBrainz } from '../src/providers/listenbrainz.mjs'
import { createMusicBrainz } from '../src/providers/musicbrainz.mjs'
import { createNavidrome } from '../src/providers/navidrome.mjs'
import { createOpenAudio } from '../src/providers/open-audio.mjs'
import { recordingExclusionKeys } from '../src/providers/recording-identity.mjs'
import { findLocalSonicPath } from '../src/providers/sonic-path.mjs'
import { createSpotifyLinks } from '../src/providers/spotify-links.mjs'

const mbid = i => '00000000-0000-0000-0000-' + String(i).padStart(12, '0')
const json = (value, status = 200) => Response.json(value, { status })
const seed = { artist: 'Example', title: 'Example track', duration: 200 }

test('recording radio ranks the entire Labs response before limit and keeps independent radio when rate limited', async () => {
  const fetchImpl = async input => {
    const url = new URL(input)
    if (url.hostname === 'labs.api.listenbrainz.org') {
      assert.equal(url.searchParams.get('recording_mbids'), mbid(10))
      return json(
        [
          [2, 7],
          [3, 8],
          [2, 9],
          [1, 9],
          [2, 3],
          [4, 6],
          [10, 20],
        ].map(([id, score]) => ({ recording_mbid: mbid(id), score })),
      )
    }
    if (url.pathname.includes('/artist/')) return json({}, 429)
    if (url.pathname.includes('/tags')) return json([{ recording_mbid: mbid(2) }])
    return json(
      Object.fromEntries(
        url.searchParams
          .get('recording_mbids')
          .split(',')
          .map(id => [
            id,
            {
              recording: { name: id },
              artist: { name: 'Artist' },
            },
          ]),
      ),
    )
  }
  const result = await createListenBrainz({ fetchImpl }).search({
    seed: { recordingMbid: mbid(10), artistMbids: [mbid(11)] },
    genres: ['ambient'],
    limit: 3,
  })
  assert.deepEqual(
    result.tracks.map(row => row.recordingMbid),
    [mbid(1), mbid(2), mbid(3)],
  )
  assert.deepEqual(result.tracks[1].catalogRanks, {
    'listenbrainz-recording': 2,
    'listenbrainz-tag:ambient': 1,
  })
  assert.match(result.warnings.join(' '), /429/)
})

test('MusicBrainz identifies a single release/length/credit match, caches it and leaves ambiguous results unresolved', async () => {
  let calls = 0
  const rows = [1, 2].map(i => ({
    id: mbid(i),
    title: seed.title,
    length: 200000,
    releases: [{ title: 'Release ' + i }],
    'artist-credit': [{ artist: { name: seed.artist, id: mbid(11) } }],
  }))
  const service = createMusicBrainz({
    fetchImpl: async (url, init) => {
      assert.match(init.headers['User-Agent'], /github\.com\/OboroAI/)
      assert.match(url.searchParams.get('query'), /artist:"Example"/)
      calls++
      return json({ count: 2, recordings: rows })
    },
  })
  assert.equal((await service.resolve(seed)).recordingMbid, undefined)
  assert.deepEqual((await service.resolve({ ...seed, album: 'Release 2' })).artistMbids, [mbid(11)])
  assert.equal((await service.resolve({ ...seed, album: 'Release 2' })).recordingMbid, mbid(2))
  assert.equal(calls, 1)
  assert.equal((await service.resolve({ ...seed, recordingMbid: mbid(3) })).recordingMbid, mbid(3))
  assert.equal(calls, 1)
})

test('Last.fm falls back to top tracks of similar artists and retains other providers on failure', async () => {
  const methods = []
  const suite = createProviderSuite(
    { listenbrainz: false, lastfm: { enabled: true, apiKey: 'test' }, deezer: { enabled: true } },
    {
      fetchImpl: async input => {
        const url = new URL(input)
        if (url.hostname === 'api.deezer.com') return json({}, 403)
        const method = url.searchParams.get('method')
        assert.equal(url.searchParams.get('api_key'), 'test')
        methods.push(method)
        if (method === 'track.getSimilar') return json({ similartracks: { track: [] } })
        if (method === 'artist.getSimilar')
          return json({ similarartists: { artist: [{ name: 'A' }, { name: 'B' }] } })
        const artist = url.searchParams.get('artist')
        return json({
          toptracks: {
            track: [{ name: 'T' + artist, artist: { name: artist }, url: 'https://www.last.fm/music/Test' }],
          },
        })
      },
    },
  )
  const result = await suite.online.search({ seed, limit: 4 })
  assert.deepEqual(
    result.tracks.map(track => track.artist),
    ['A', 'B'],
  )
  assert.match(result.warnings.join(' '), /403/)
  assert.equal(methods.length, 4)
  assert.ok(result.tracks.every(track => !track.audioSource && track.attribution === 'Last.fm'))
  assert.equal(await suite.getCandidateAudio(result.tracks[0]), null)
  assert.ok(!JSON.stringify(result).includes('api_key'))
})

test('Deezer strips audio and exposes only official links and the widget', async () => {
  const suite = createProviderSuite(
    { listenbrainz: false, deezer: { enabled: true } },
    {
      fetchImpl: async input =>
        json(
          new URL(input).pathname.includes('/playlist/')
            ? {
                data: [
                  { id: 42, artist: { name: 'A' }, title: 'T', preview: 'https://invalid.test/disallowed.mp3' },
                ],
              }
            : { data: [{ id: 123 }] },
        ),
    },
  )
  const result = await suite.online.search({ explicitGenre: 'jazz' })
  assert.equal(result.tracks[0].deezerId, '42')
  assert.ok(!JSON.stringify(result).includes('disallowed'))
  assert.match((await suite.enrich(result.tracks[0])).links[0].widgetUrl, /^https:\/\/widget.deezer.com\//)
  assert.equal(await suite.readPlaybackAudio(result.tracks[0]), null)
})

test('Spotify checks ISRC, explicit market and exact edition after ranking', async () => {
  const calls = []
  const spotify = createSpotifyLinks(
    { enabled: true, clientId: 'client', clientSecret: 'secret', market: 'GB' },
    {
      fetchImpl: async input => {
        const url = new URL(input)
        if (url.pathname.endsWith('/token')) return json({ access_token: 'token', expires_in: 3600 })
        calls.push(url.searchParams.get('q'))
        assert.equal(url.searchParams.get('market'), 'GB')
        const base = {
          id: 'a'.repeat(22),
          name: seed.title,
          artists: [{ name: seed.artist }],
          duration_ms: 200000,
        }
        return json({
          tracks: {
            items:
              calls.length === 1
                ? [{ ...base, duration_ms: 500000 }]
                : [base, { ...base, name: 'Example track (Live)' }],
          },
        })
      },
    },
  )
  const url = await spotify.link({ ...seed, isrc: 'USAAA0100001' })
  assert.equal(calls[0], 'isrc:USAAA0100001')
  assert.match(url, /^https:\/\/open.spotify.com\/track\//)
  assert.equal(calls.length, 2)
})

test('Open audio verifies original bytes, keeps playback/analysis consent distinct, caches by content and rejects tampering', async () => {
  const bytes = Buffer.from('OggS data')
  const base = {
    ...seed,
    attribution: 'A',
    license: 'CC0-1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    sourceUrl: 'https://example.org/work',
    audioUrl: 'https://example.org/work.ogg',
    sha256: createHash('sha256').update(bytes).digest('hex'),
  }
  const manifest = {
    version: 1,
    recordings: [
      { ...base, id: 'only-play', allowPlayback: true },
      { ...base, id: 'only-analyze', allowAnalysis: true },
      { ...base, id: 'changed', sha256: '0'.repeat(64), allowAnalysis: true },
    ],
  }
  let calls = 0
  const open = createOpenAudio(
    { enabled: true, manifest },
    {
      fetchImpl: () => {
        calls++
        return new Response(bytes)
      },
    },
  )
  const { tracks } = await open.search({})
  assert.equal(await open.readAudio({ ...tracks[0], hasAudio: true }), null)
  assert.deepEqual(await open.readAudio(tracks[0], { playback: true }), bytes)
  assert.equal(await open.readAudio(tracks[1], { playback: true }), null)
  assert.deepEqual(await open.readAudio(tracks[1]), bytes)
  assert.equal(calls, 1)
  await assert.rejects(open.readAudio(tracks[2]), /SHA-256/)
})

test('Navidrome checks library and instance scope for every stream and negotiates Sonic Path capability', async () => {
  const calls = []
  const row = { id: '123', title: 'Track', artist: 'Artist' }
  const outside = { id: '456', title: 'Other', artist: 'Artist', musicFolderId: '2' }
  const nav = createNavidrome(
    {
      enabled: true,
      url: 'https://nav.test/music',
      username: 'alice',
      password: 'secret',
      musicFolderId: '1',
      sonic: true,
    },
    {
      fetchImpl: async input => {
        const url = new URL(input)
        assert.ok(!url.href.includes('secret'))
        const method = url.pathname.match(/\/rest\/(\w+)\.view/)[1]
        calls.push(method)
        let result
        if (method === 'search3') {
          assert.equal(url.searchParams.get('musicFolderId'), '1')
          result = { searchResult3: { song: [row] } }
        } else if (method === 'getSong') result = { song: url.searchParams.get('id') === '456' ? outside : row }
        else if (method === 'stream') return new Response(Buffer.from('ID3 bytes'))
        else if (method === 'getOpenSubsonicExtensions')
          result = { openSubsonicExtensions: [{ name: 'sonicSimilarity', versions: [1] }] }
        else if (method === 'getSonicSimilarTracks' || method === 'findSonicPath')
          result = { sonicMatch: [{ entry: row }, { entry: outside }] }
        else result = { similarSongs2: { song: [row] } }
        return json({ 'subsonic-response': { status: 'ok', ...result } })
      },
    },
  )
  const [track] = (await nav.search({ query: 'Track' })).tracks
  assert.equal(await nav.get('navidrome:another:123'), undefined)
  assert.equal(await nav.get(track.id.replace(/:123$/, ':456')), undefined)
  assert.deepEqual(await nav.readAudio(track), Buffer.from('ID3 bytes'))
  assert.ok((await nav.search({ seed: track })).tracks.every(song => song.id === track.id))
  assert.ok(calls.includes('getSonicSimilarTracks'))
  assert.deepEqual(await nav.findSonicPath({ fromId: track.id, toId: track.id }), [track.id])
})

test('local Sonic Path traverses compatible vectors and history exclusions also match external aliases', () => {
  const entries = [
    [1, 0],
    [0.85, 0.2],
    [0.25, 0.9],
    [0, 1],
  ].map((embedding, i) => ({ id: String(i), embedding, version: 'v1' }))
  assert.deepEqual(
    findLocalSonicPath([...entries, { id: 'other', embedding: [0.7, 0.7], version: 'v2' }], {
      fromId: '0',
      toId: '3',
      steps: 2,
    }),
    ['0', '1', '2', '3'],
  )
  const original = { ...seed, id: 'local-7', recordingMbid: mbid(2), isrc: 'USAAA0100001' }
  const excluded = createCandidateExclusion({ excludeIdentities: recordingExclusionKeys(original) })
  assert.ok(excluded({ id: 'other', ...seed, provider: 'lastfm', recordingMbid: mbid(2) }))
  assert.equal(Boolean(excluded({ id: 'local-7', ...seed, provider: 'lastfm' })), false)
})

test('offline enrichment and search do not call a network provider for either spelling of disabled ListenBrainz', async () => {
  for (const listenbrainz of [false, { enabled: false }]) {
    const suite = createProviderSuite(
      { listenbrainz },
      { fetchImpl: () => assert.fail('unexpected network call') },
    )
    const recording = { ...seed, recordingMbid: mbid(1) }
    const details = await suite.enrich(recording)
    assert.deepEqual(details.warnings, [])
    assert.deepEqual(details.releases, [])
    assert.equal(suite.navidrome, undefined)
    assert.deepEqual((await suite.online.search({ seed: recording })).tracks, [])
  }
})

test('AcoustID only submits an explicitly enabled fingerprint and rejects ambiguous high confidence records', async () => {
  const { createAcoustId } = await import('../src/providers/acoustid.mjs')
  const input = { ...seed, fingerprint: 'AQABAA' }
  let calls = 0
  const api = {
    fetchImpl: async (input, init) => {
      assert.equal(input, 'https://api.acoustid.org/v2/lookup')
      assert.equal(init.body.get('fingerprint'), 'AQABAA')
      assert.equal(init.body.get('client'), 'test')
      assert.equal(init.body.get('duration'), '200')
      calls++
      return json({
        status: 'ok',
        results: [
          { score: 0.95, recordings: calls === 1 ? [{ id: mbid(12) }, { id: mbid(13) }] : [{ id: mbid(12) }] },
        ],
      })
    },
  }
  assert.equal((await createAcoustId({}, api).resolve(input)).recordingMbid, undefined)
  assert.equal(calls, 0)
  const provider = createAcoustId({ enabled: true, clientKey: 'test' }, api)
  assert.equal((await provider.resolve(input)).recordingMbid, undefined)
  assert.equal((await provider.resolve(input)).recordingMbid, mbid(12))
})

test('AcoustID ignores stitched analysis windows of a long file', async () => {
  const { createAcoustId } = await import('../src/providers/acoustid.mjs')
  const { sourceWindows } = await import('../src/library/file-audio.mjs')
  const bytes = Buffer.from('OggS short windows')
  bytes[sourceWindows] = { duration: 3200, windows: [] }
  const provider = createAcoustId(
    { enabled: true, clientKey: 'test' },
    {
      readReferenceAudio: () => bytes,
      fetchImpl: () => assert.fail('only contiguous recordings can be fingerprinted'),
    },
  )
  assert.equal(await provider.resolve(seed), seed)
})

test('a known recording independently resolves its artist through public MBID metadata', async () => {
  const calls = []
  const lb = createListenBrainz({
    fetchImpl: async input => {
      const url = new URL(input)
      calls.push(url.pathname)
      if (url.hostname.startsWith('labs.')) return json({}, 429)
      if (url.pathname.includes('/artist/')) return json({ [mbid(3)]: [{ recording_mbid: mbid(9) }] })
      const id = url.searchParams.get('recording_mbids')
      return json({
        [id]: {
          artist: { name: 'Example', artists: [{ artist_mbid: mbid(3) }] },
          recording: { name: 'By MBID' },
        },
      })
    },
  })
  const result = await lb.search({ seed: { recordingMbid: mbid(1) } })
  assert.equal(result.tracks[0].recordingMbid, mbid(9))
  assert.deepEqual(result.tracks[0].catalogRanks, { 'listenbrainz-artist': 1 })
  assert.match(result.warnings.join(' '), /429/)
  assert.ok(!calls.some(path => path.includes('/lookup')))
})
