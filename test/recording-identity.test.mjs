import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRecordingIndex } from '../src/providers/recording-identity.mjs'

const recordingMbid = '11111111-1111-4111-8111-11111111111a'
const otherMbid = '22222222-2222-4222-8222-22222222222b'
const local = { id: 'local', artist: 'Björk', title: 'All Is Full of Love', duration: 246 }

test('a recording MBID resolves aliases despite different catalog credits and ISRCs', () => {
  const index = createRecordingIndex()
  const track = { ...local, mbzRecordingId: recordingMbid, isrc: 'GBBTF9900001' }
  const online = {
    id: 'online', provider: 'listenbrainz', title: 'All Is Full of Love',
    artist: 'Björk featuring an alternate credit', recordingMbid: recordingMbid.toUpperCase(),
    isrcs: ['GBBTF9900002'],
  }

  index.add(track)
  assert.equal(index.find(online), track)

  index.add(online, track)
  assert.equal(index.find({ id: 'third', provider: 'another', isrc: 'gb-btf-99-00002' }), track)
})

test('provider track IDs stay in their own namespaces', () => {
  const index = createRecordingIndex()
  const original = {
    ...local, id: 'recording-1', providerTrackId: '42', candidateSources: ['listenbrainz-tag:pop'],
  }
  index.add(original)

  assert.equal(index.find({ id: 'recording-1', provider: 'other' }), undefined)
  assert.equal(index.find({ id: 'recording-1', candidateSources: ['local'] }), undefined)
  assert.equal(index.find({ id: 'recording-1', candidateSources: ['listenbrainz-artist'] }), original)
  assert.equal(index.find({ id: 'recording-2', provider: 'listenbrainz', providerTrackId: '42' }), original)
})

test('conflicting known recording MBIDs and ISRCs prevent a weaker match', () => {
  const index = createRecordingIndex()
  index.add({ ...local, recordingMbid, isrc: 'GBBTF9900001' })

  assert.equal(index.find({ ...local, id: 'second', recordingMbid: otherMbid, isrc: 'GBBTF9900001' }), undefined)
  assert.equal(index.find({ ...local, id: 'second', isrc: 'GBBTF9900002' }), undefined)
})

test('metadata fallback checks full credited names and duration and keeps different versions', () => {
  const index = createRecordingIndex()
  index.add(local)
  const differentSource = { ...local, id: 'online', provider: 'listenbrainz', artist: { name: 'Bjork' } }

  assert.equal(index.find({ ...differentSource, title: 'All Is Full of Love!', duration: 248 }), local)
  assert.equal(index.find({ ...differentSource, duration: undefined }), local)
  assert.equal(index.find({ ...differentSource, duration: 260 }), undefined)
  assert.equal(index.find({ ...differentSource, artist: 'Cover Artist' }), undefined)

  for (const version of ['Live', 'Remix', 'Radio Edit']) {
    assert.equal(index.find({ ...differentSource, title: `All Is Full of Love (${version})` }), undefined)
  }
})

test('ambiguous title and artist require a stronger identifier or a compatible duration', () => {
  const index = createRecordingIndex()
  const first = { ...local, recordingMbid }
  const second = { ...local, id: 'second', duration: 285, recordingMbid: otherMbid }
  index.add(first)
  index.add(second)

  const unknownVersion = { ...local, id: 'online', duration: undefined }
  assert.equal(index.find(unknownVersion), undefined)
  assert.equal(index.find({ ...unknownVersion, duration: 283 }), second)
  assert.equal(index.find({ ...unknownVersion, recordingMbid }), first)
})
