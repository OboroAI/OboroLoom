import assert from 'node:assert/strict'
import { test } from 'node:test'
import { identity } from '../src/ranking.mjs'
import { combineProviders } from '../src/providers/combine.mjs'

const recordingMbid = '34ff68bd-9c9b-40ce-bd71-cc5137f0689d'
const localStatus = { id: 'local', name: 'Local tracks', enabled: true }
const onlineStatus = { id: 'listenbrainz', name: 'ListenBrainz', enabled: true }

function provider(tracks, status, warnings = []) {
  return { search: () => ({ tracks, providers: [status], warnings }) }
}

function localTrack(id, fields = {}) {
  return { id, artist: `Artist ${id}`, title: `Track ${id}`, catalogScore: 12, ...fields }
}

function onlineTrack(id, fields = {}) {
  return {
    id, artist: `Artist ${id}`, title: `Track ${id}`,
    candidateSources: ['listenbrainz-tag:ambient'], catalogRanks: { 'listenbrainz-tag:ambient': 2 },
    catalogScore: .5, ...fields,
  }
}

test('shared recordings retain local audio and collect both catalog positions before the limit', async () => {
  const shared = localTrack('local-shared', { hasAudio: true, artist: 'Local Credit', recordingMbid })
  const sharedOnline = onlineTrack(recordingMbid, {
    artist: 'Alternate Credit', recordingMbid, url: `https://musicbrainz.org/recording/${recordingMbid}`,
  })
  const providers = combineProviders({
    local: provider([shared, localTrack('local-only')], localStatus),
    online: provider([sharedOnline, onlineTrack('online-only')], onlineStatus),
  })

  const result = await providers.search({ limit: 2 })

  assert.deepEqual(result.tracks.map(track => track.id), ['local-shared', 'online-only'])
  assert.equal(result.tracks[0].hasAudio, true)
  assert.equal(result.tracks[0].artist, 'Local Credit')
  assert.equal(result.tracks[0].url, sharedOnline.url)
  assert.deepEqual(result.tracks[0].candidateSources, ['local', 'listenbrainz-tag:ambient'])
  assert.deepEqual(result.tracks[0].catalogRanks, { local: 1, 'listenbrainz-tag:ambient': 2 })
  assert.deepEqual(result.tracks.map(track => track.catalogScore), [1, .5])
  assert.deepEqual(result.providers, [localStatus, onlineStatus])
})

test('acoustic searches reserve analysis slots while keeping network candidates in the pool', async () => {
  const providers = combineProviders({
    local: provider([1, 2, 3, 4].map(id => localTrack(`local-${id}`, { hasAudio: true })), localStatus),
    online: provider([1, 2, 3, 4].map(id => onlineTrack(`online-${id}`)), onlineStatus),
  })

  const result = await providers.search({ acoustic: true, analysisLimit: 3, limit: 4 })

  assert.deepEqual(result.tracks.map(track => track.id), ['local-1', 'local-2', 'local-3', 'online-1'])
})

test('soft caps leave room for a distinct artist and album, then backfill available tracks', async () => {
  const sameArtist = ['Repeat', 'Repeat', 'Repeat', 'Different', 'Other'].map((album, index) =>
    localTrack(`repeat-${index + 1}`, { artist: 'Repeat artist', album }))
  const providers = combineProviders({
    local: provider([...sameArtist, localTrack('distinct')], localStatus),
    online: provider([], onlineStatus),
  })

  const result = await providers.search({ limit: 6 })

  assert.deepEqual(result.tracks.map(track => track.id), [
    'repeat-1', 'repeat-2', 'repeat-4', 'distinct', 'repeat-3', 'repeat-5',
  ])
})

test('only the requested recording and legacy exclusions are removed before the candidate limit', async () => {
  const reference = localTrack('ref', { title: 'Track', recordingMbid })
  const skip = localTrack('skip')
  const providers = combineProviders({
    local: provider([reference, skip, localTrack('local-hit')], localStatus),
    online: provider([
      onlineTrack(recordingMbid, { artist: 'Other Credit', recordingMbid }),
      onlineTrack('variant', { title: 'Track (Live)', artist: reference.artist }),
    ], onlineStatus),
  })

  const result = await providers.search({ reference, excludeIdentities: new Set([identity(skip)]), limit: 2 })

  assert.deepEqual(result.tracks.map(track => track.id), ['local-hit', 'variant'])
})

test('applying an exclusion to the canonical recording removes aliases from both providers', async () => {
  const local = localTrack('shared', { recordingMbid })
  const alias = onlineTrack(recordingMbid, { recordingMbid, artist: 'Other credit' })
  const providers = combineProviders({
    local: {
      search({ excludeIdentities }) {
        const tracks = [local, localTrack('local-hit')].filter(track => !excludeIdentities.has(identity(track)))

        return { tracks, providers: [localStatus] }
      },
    },
    online: provider([alias, onlineTrack('online-hit')], onlineStatus),
  })

  const result = await providers.search({ limit: 2, excludeIdentities: new Set([identity(local)]) })

  assert.deepEqual(result.tracks.map(track => track.id), ['local-hit', 'online-hit'])
})

test('an untagged local track stays separate when two online editions match its metadata', async () => {
  const artist = 'Shared Artist'
  const title = 'Shared Title'
  const [first, second] = [recordingMbid, '4dd528e3-f2ad-4c88-8cba-ae01f4335422']
  const local = provider([localTrack('local', { artist, title, duration: 180, hasAudio: true })], localStatus)
  const online = provider([first, second].map(mbid => onlineTrack(mbid, {
    artist, title, duration: 180, recordingMbid: mbid,
  })), onlineStatus)

  const result = await combineProviders({ local, online }).search()

  assert.deepEqual(result.tracks.map(track => track.id), ['local', first, second])
  assert.deepEqual(result.tracks[0].candidateSources, ['local'])
  assert.equal(result.tracks[0].recordingMbid, undefined)
})

test('an online match outside the local search keeps its position and gains the local file', async () => {
  const first = localTrack('local-first')
  const second = localTrack('local-second')
  const isrc = 'GBAYE0601498'
  const additional = localTrack('local-audio', { isrc, hasAudio: true })
  const alias = localTrack('local-alias', { isrc, recordingMbid })
  const local = {
    ...provider([first, second], localStatus),
    findRecordings: track => track.recordingMbid === recordingMbid ? [additional, alias] : [],
  }
  const online = provider([onlineTrack('online-first'), onlineTrack(recordingMbid, { recordingMbid })], onlineStatus)

  const result = await combineProviders({ local, online }).search({ limit: 4 })

  assert.deepEqual(result.tracks.map(track => track.id), ['local-first', 'online-first', 'local-second', 'local-audio'])
  assert.deepEqual(result.tracks[3].candidateSources, ['local', 'listenbrainz-tag:ambient'])
  assert.deepEqual(result.tracks[3].catalogRanks, { 'listenbrainz-tag:ambient': 2 })
  assert.equal(result.tracks[3].hasAudio, true)
})

test('distinct recordings with colliding catalog IDs keep a unique result and the local ID', async () => {
  const providers = combineProviders({
    local: provider([localTrack(recordingMbid, { artist: 'Local Artist', hasAudio: true })], localStatus),
    online: provider([onlineTrack(recordingMbid, { recordingMbid })], onlineStatus),
  })

  const result = await providers.search()

  assert.equal(result.tracks.length, 2)
  assert.equal(result.tracks[0].id, recordingMbid)
  assert.notEqual(result.tracks[1].id, recordingMbid)
  assert.equal(result.tracks[1].recordingMbid, recordingMbid)
})

test('a thrown online failure still yields local candidates, and caller cancellation propagates', async () => {
  const local = provider([localTrack('local-only')], localStatus)
  const unavailable = combineProviders({
    local,
    online: { search: async () => { throw new Error('Connection refused') } },
  })

  const fallback = await unavailable.search()

  assert.deepEqual(fallback.tracks.map(track => track.id), ['local-only'])
  assert.deepEqual(fallback.providers, [localStatus])
  assert.deepEqual(fallback.warnings, ['Online catalog unavailable.'])

  const controller = new AbortController()
  const cancelled = new Error('Search cancelled')
  const cancelledSearch = combineProviders({
    local,
    online: { search: async ({ signal }) => {
      controller.abort(cancelled)
      signal.throwIfAborted()
    } },
  })

  await assert.rejects(cancelledSearch.search({ signal: controller.signal }), error => error === cancelled)
})

test('external discovery excludes the entire local recording group before spending the result budget', async () => {
  const alias = onlineTrack('alias', { recordingMbid })
  const matches = combineProviders({
    local: { ...provider([],localStatus), findRecordings: candidate => candidate.recordingMbid === recordingMbid ? [localTrack('mine',{recordingMbid})] : [] },
    online: provider([alias,onlineTrack('new')],onlineStatus),
  })
  const result = await matches.search({hideLibrary:true,limit:1})
  assert.deepEqual(result.tracks.map(track=>track.id),['new'])
})

test('hiding the library also removes a server recording and all confirmed provider aliases', async () => {
  const serverTrack = onlineTrack('navidrome:owner:1', { provider: 'navidrome', candidateSources: ['navidrome-similar'], recordingMbid })
  const externalAlias = onlineTrack('lastfm:alias', { recordingMbid })
  const fresh = onlineTrack('independent')
  const matches = combineProviders({ local: provider([], localStatus), online: provider([externalAlias, serverTrack, fresh], onlineStatus) })

  const hidden = await matches.search({ hideLibrary: true, limit: 1 })
  assert.deepEqual(hidden.tracks.map(track => track.id), [fresh.id])
  assert.equal((await matches.search({ limit: 4 })).tracks.length, 2)
})

test('a licensed external recording supplies missing bytes while a local audio file keeps its own provenance', async () => {
  const audio = onlineTrack('open-audio:x', { recordingMbid, provider:'open-audio', hasAudio:true, canPreview:true,
    audioSource:'open-audio',audioSourceId:'open-audio:x',license:'CC BY',licenseUrl:'https://example.org/license',
    sourceUrl:'https://example.org/credit',attribution:'Artist' })
  for (const hasAudio of [false,true]) {
    const matches = combineProviders({
      local: provider([localTrack('mine',{hasAudio,recordingMbid})],localStatus), online: provider([audio],onlineStatus),
    })
    const [result]=(await matches.search({limit:1})).tracks
    assert.equal(result.id,'mine')
    assert.equal(result.hasAudio,true)
    assert.equal(result.audioSource,hasAudio?undefined:'open-audio')
    assert.equal(result.license,hasAudio?undefined:'CC BY')
    assert.equal(result.links[0].attribution,'Artist')
  }
})

test('a playback-only recording merged with a local catalog entry stays ineligible for model input',async()=>{
  const remote={...localTrack('open-audio:x'),canPreview:true,hasAudio:false,provider:'open-audio',audioSource:'open-audio',audioSourceId:'open-audio:x',recordingMbid}
  const shared=combineProviders({local:provider([localTrack('local-catalog',{recordingMbid})],localStatus),online:provider([remote],onlineStatus)})
  const [track]=(await shared.search({limit:1})).tracks
  assert.equal(track.id,'local-catalog')
  assert.equal(track.canPreview,true)
  assert.equal(track.hasAudio,false)
  assert.equal(track.audioSourceId,remote.id)
})
