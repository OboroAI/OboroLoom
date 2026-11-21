import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createScrobbler } from '../web/server/scrobble.mjs'

test('separate scrobble login, listening threshold, retry, deduplication and disconnect', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'oboro-listens-'))
  t.after(() => rm(directory, { force: true, recursive: true }))
  const delivered = []
  let online = false
  const fetchImpl = async (url, options) => {
    if (String(url).includes('validate-token'))
      return Response.json({ valid: true, user_name: 'test' })
    if (!online) return new Response('', { status: 503 })
    delivered.push(JSON.parse(options.body))
    return Response.json({ status: 'ok' })
  }
  const open = () => createScrobbler({ directory, fetchImpl })
  let client = open()
  assert.equal(client.enabled, false)
  await client.connect('listenbrainz', 'connect', 'mock')
  let event = {
    id: 'e9db0454-9c43-427c-b718-f13e35ccaf59',
    track: { title: 'A', artist: 'B', duration: 100 },
    playedSeconds: 60,
    startedAt: Date.now() - 61000,
  }
  await assert.rejects(
    client.submit({ ...event, playedSeconds: 2 }),
    /threshold/,
  )
  await client.submit(event)
  await client.close()
  online = true
  client = open()
  assert.equal(client.accounts().listenbrainz.connected, true)
  await client.submit(event)
  await client.submit(event)
  assert.equal(delivered.length, 1)
  assert.equal(
    delivered[0].payload[0].listened_at,
    Math.floor(event.startedAt / 1000),
  )
  await client.submit({ ...event, nowPlaying: true })
  assert.equal(delivered[1].listen_type, 'playing_now')
  await client.connect('listenbrainz', 'disconnect')
  assert.equal((await client.submit(event)).accepted, false)
  await client.close()
})
test('Last.fm token needs a separate confirmation and session credentials stay on server', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'oboro-lastfm-'))
  t.after(() => rm(directory, { force: true, recursive: true }))
  const config = { lastfm: { apiKey: 'app-key', sharedSecret: 'secret' } }
  const client = createScrobbler({
    directory,
    config,
    fetchImpl: async (url, options) => {
      assert.ok(options.body.has('api_sig'))
      return Response.json(
        options.body.get('method') === 'auth.getToken'
          ? { token: 'temporary' }
          : { session: { name: 'listener', key: 'sensitive-session' } },
      )
    },
  })
  t.after(() => client.close())
  await assert.rejects(client.connect('lastfm', 'finish'))
  assert.match(
    (await client.connect('lastfm', 'start')).authorizeUrl,
    /last.fm\/api\/auth/,
  )
  const result = await client.connect('lastfm', 'finish')
  assert.equal(result.lastfm.connected, true)
  assert.ok(!JSON.stringify(result).includes('sensitive'))
})
