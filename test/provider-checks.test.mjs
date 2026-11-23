import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { createProviderSuite } from '../src/providers/configuration.mjs'

test('manual checks of disabled providers do not enable search or mutate configuration', async () => {
  const config = {
    listenbrainz: false,
    deezer: { enabled: false },
    spotify: { enabled: false, clientId: 'client', clientSecret: 'secret', market: 'US' },
    lastfm: { enabled: false, apiKey: 'key' },
    navidrome: { enabled: false, url: 'https://music.example.org', username: 'user', password: 'password', musicFolderId: '2' },
  }
  const saved = JSON.stringify(config)
  const requests = []
  const suite = createProviderSuite(config, { fetchImpl: async input => {
    const url = new URL(input)
    requests.push(url)
    if (url.hostname === 'api.listenbrainz.org') return Response.json([])
    if (url.hostname === 'api.deezer.com') return Response.json({ data: [] })
    if (url.hostname === 'accounts.spotify.com') return Response.json({ access_token: 'test', expires_in: 3600 })
    if (url.hostname === 'api.spotify.com') return Response.json({ tracks: { items: [] } })
    if (url.hostname === 'ws.audioscrobbler.com') return Response.json({ artist: { name: 'Björk' } })
    if (url.pathname.includes('getMusicFolders')) {
      return Response.json({ 'subsonic-response': { status: 'ok', musicFolders: { musicFolder: [{ id: 2 }] } } })
    }
    return Response.json({ 'subsonic-response': { status: 'ok' } })
  } })

  assert.equal(suite.status().find(source => source.id === 'listenbrainz').configured, true)
  assert.equal(suite.status().find(source => source.id === 'deezer').configured, true)
  for (const id of ['listenbrainz', 'deezer', 'spotify', 'lastfm', 'navidrome']) {
    await assert.rejects(suite.check(id), /disabled/)
    await suite.check(id, { allowDisabled: true })
  }
  assert.equal(JSON.stringify(config), saved)
  assert.ok(suite.status().every(source => !source.enabled))
  const beforeSearch = requests.length
  await suite.online.search({ query: 'ambient' })
  assert.equal(requests.length, beforeSearch)

  await suite.check('spotify', { allowDisabled: true })
  assert.equal(requests.filter(url => url.hostname === 'accounts.spotify.com').length, 2)
  assert.equal(requests.filter(url => url.hostname === 'api.spotify.com').length, 2)
})

test('Spotify reports a rejected search even when token acquisition succeeds', async () => {
  const suite = createProviderSuite({ spotify: { enabled: true, clientId: 'client', clientSecret: 'secret', market: 'US' } }, {
    fetchImpl: async input => new URL(input).hostname === 'accounts.spotify.com'
      ? Response.json({ access_token: 'test', expires_in: 3600 }) : Response.json({}, { status: 403 }),
  })
  await assert.rejects(suite.check('spotify'), /HTTP 403/)
})

test('ListenBrainz distinguishes valid empty results from failed requests', async () => {
  const empty = createProviderSuite({}, { fetchImpl: async () => Response.json([]) })
  assert.match(await empty.check('listenbrainz'), /no sample matches/)
  const failed = createProviderSuite({}, { fetchImpl: async () => Response.json({}, { status: 503 }) })
  await assert.rejects(failed.check('listenbrainz'), /503/)
})

test('Open audio checks reread manifests and fetch audio without enabling the provider', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'oboro-probe-'))
  const audio = Buffer.from('OggS test audio')
  const manifest = join(directory, 'manifest.json')
  const record = {
    id: 'test', title: 'Test', artist: 'Artist', license: 'CC0', attribution: 'Test',
    sourceUrl: 'https://example.org/source', licenseUrl: 'https://example.org/license',
    audioUrl: 'https://example.org/audio', sha256: createHash('sha256').update(audio).digest('hex'), allowPlayback: true,
  }
  let calls = 0
  const suite = createProviderSuite({ openAudio: { enabled: false, manifest } }, {
    fetchImpl: async () => { calls++; return new Response(audio) },
  })

  try {
    await writeFile(manifest, JSON.stringify({ version: 1, recordings: [record] }))
    await suite.check('open-audio', { allowDisabled: true })
    await suite.check('openAudio', { allowDisabled: true })
    assert.equal(calls, 2)
    await writeFile(manifest, JSON.stringify({ version: 1, recordings: [] }))
    await assert.rejects(suite.check('open-audio', { allowDisabled: true }), /empty/)
    assert.equal(suite.status().find(source => source.id === 'open-audio').enabled, false)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('AcoustID checks require an actual fingerprint and API response', { skip: process.platform === 'win32' }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'oboro-fpcalc-'))
  const originalPath = process.env.PATH
  const executable = join(directory, 'fpcalc')
  let calls = 0
  const suite = createProviderSuite({ acoustid: { enabled: false, clientKey: 'fixture' } }, {
    fetchImpl: async (_url, init) => {
      calls++
      assert.equal(init.body.get('client'), 'fixture')
      assert.equal(init.body.get('fingerprint'), 'AQABAA')
      return Response.json({ status: 'ok', results: [] })
    },
  })

  try {
    process.env.PATH = directory + delimiter + originalPath
    await writeFile(executable, '#!/bin/sh\necho \'{"duration":3,"fingerprint":""}\'\n', { mode: 0o755 })
    await assert.rejects(suite.check('acoustid', { allowDisabled: true }), /usable audio fingerprint/)
    assert.equal(calls, 0)
    await writeFile(executable, '#!/bin/sh\necho \'{"duration":3,"fingerprint":"AQABAA"}\'\n')
    assert.match(await suite.check('acoustid', { allowDisabled: true }), /fpcalc connected/)
    assert.equal(calls, 1)
    assert.equal(suite.status().find(source => source.id === 'acoustid').enabled, false)
  } finally {
    if (originalPath === undefined) delete process.env.PATH
    else process.env.PATH = originalPath
    await rm(directory, { recursive: true, force: true })
  }
})

test('Provider probes respect cancellation and transport timeouts', async () => {
  const suite = createProviderSuite({ deezer: { enabled: true } }, {
    timeoutMs: 10,
    fetchImpl: (_url, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }),
  })
  const controller = new AbortController()
  const pending = suite.check('deezer', { signal: controller.signal })
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  // Keep the test process alive while the unref'ed AbortSignal timeout expires.
  const keepAlive = setTimeout(() => {}, 1000)
  try {
    await assert.rejects(suite.check('deezer'), /timed out or network unavailable/)
  } finally {
    clearTimeout(keepAlive)
  }
})
