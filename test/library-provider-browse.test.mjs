import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { browseCollection } from '../src/library/collection-browse.mjs'
import { createLocalTracks } from '../src/local-tracks.mjs'
import { smartQueue } from '../src/smart-queue.mjs'
import { canPlayRecording } from '../web/public/recordings.js'
import { startWeb } from '../web/server.mjs'

test('library endpoint searches the selected server folder for artists, albums and songs alongside local matches', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'oboro-library-search-'))
  const seen = []
  const rows = {
    song: [{ id: 's1', title: 'Orbit', artist: 'Aster', album: 'Orbit' }],
    album: [{ id: '1', name: 'Orbit', artist: 'Aster', songCount: 8 }],
    artist: [{ id: '1', name: 'Aster', albumCount: 2 }],
  }
  const api = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost')
    seen.push({ pathname, params: Object.fromEntries(searchParams) })
    const searchResult3 = {}
    for (const key of Object.keys(rows)) {
      if (Number(searchParams.get(key + 'Count')) > 0)
        searchResult3[key] = [
          ...rows[key],
          { ...rows[key][0], id: 'unselected', musicFolderId: '2' },
        ]
    }
    res.setHeader('Content-Type', 'application/json')
    res.end(
      JSON.stringify({ 'subsonic-response': { status: 'ok', searchResult3 } }),
    )
  })
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    api.closeAllConnections()
    await new Promise(resolve => api.close(resolve))
    await rm(directory, { recursive: true, force: true })
  })

  const catalog = join(directory, 'library.json')
  const providerFile = join(directory, 'providers.json')
  await writeFile(
    catalog,
    JSON.stringify([
      {
        id: 'local',
        title: 'Tide',
        album: 'Orbit Remixes',
        artist: 'Aster Trio',
      },
    ]),
  )
  await writeFile(
    providerFile,
    JSON.stringify({
      listenbrainz: false,
      navidrome: {
        enabled: true,
        url: 'http://127.0.0.1:' + api.address().port,
        username: 'reader',
        password: 'mock',
        musicFolderId: '1',
      },
    }),
  )
  const web = await startWeb({
    stateDirectory: directory,
    catalog,
    providerFile,
    audio: false,
    port: 0,
  })
  t.after(() => web.close())
  const browse = async (kind, q) => {
    const response = await fetch(
      web.origin + '/api/library?' + new URLSearchParams({ kind, q }),
    )
    assert.equal(response.status, 200)
    return response.json()
  }
  const [song, local] = await browse('track', 'Orbit')
  assert.equal(song.title, 'Orbit')
  assert.equal(local.id, 'local')
  const [album, localAlbum] = await browse('album', 'Orbit')
  assert.equal(album.count, 8)
  assert.equal(album.artist, 'Aster')
  assert.equal(localAlbum.title, 'Orbit Remixes')
  const [artist, localArtist] = await browse('artist', 'Aster')
  assert.equal(artist.albumCount, 2)
  assert.equal(localArtist.title, 'Aster Trio')
  assert.notEqual(album.id, artist.id)
  for (const [i, key] of ['song', 'album', 'artist'].entries()) {
    const { pathname, params } = seen[i]
    assert.equal(pathname, '/rest/search3.view')
    assert.equal(params.musicFolderId, '1')
    assert.deepEqual(
      ['song', 'album', 'artist'].filter(
        kind => Number(params[kind + 'Count']) > 0,
      ),
      [key],
    )
  }
})

test('an unreachable server preserves matching local results and cancellation still interrupts a local fallback', async () => {
  const local = createLocalTracks([{ id: 'a', title: 'Orbit', artist: 'Solo' }])
  const remote = {
    browse: async () => {
      throw new Error('Navidrome unreachable')
    },
  }
  assert.equal(
    (
      await browseCollection(local, remote, { kind: 'artist', query: 'Solo' })
    )[0].title,
    'Solo',
  )
  await assert.rejects(
    browseCollection(local, remote, { kind: 'album', query: 'Other' }),
    /unreachable/,
  )
  const signal = AbortSignal.abort()
  await assert.rejects(
    browseCollection(local, remote, { kind: 'artist', query: 'Solo', signal }),
    { name: 'AbortError' },
  )
})

test('playback controls and smart queue respect playback-only and analysis-only rights independently', () => {
  const base = { title: 'Source', artist: 'Artist', audioSource: 'open-audio' }
  const analysis = {
    ...base,
    id: 'analysis',
    canPreview: false,
    hasAudio: true,
  }
  const playback = {
    ...base,
    id: 'playback',
    canPreview: true,
    hasAudio: false,
  }
  assert.equal(canPlayRecording(analysis), false)
  assert.equal(canPlayRecording(playback), true)
  assert.equal(
    canPlayRecording({ audioSource: 'open-audio', hasAudio: true }),
    false,
  )
  assert.equal(canPlayRecording({ candidateSources: ['local'] }), true)
  assert.equal(
    canPlayRecording({ candidateSources: ['local'], hasAudio: false }),
    false,
  )
  assert.deepEqual(
    smartQueue({ tracks: [analysis, playback] }).map(item => item.track.id),
    ['playback'],
  )
})
