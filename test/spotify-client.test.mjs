import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSpotifyClient, spotifyTrackUri, loadSpotifySdk } from '../web/public/spotify/client.js'

const a = { title: 'A', spotifyUri: 'spotify:track:1234567890123456789012' }
const b = { title: 'B', spotifyUrl: 'https://open.spotify.com/track/abcdefghijklmnopqrstuv' }
const flush = () => new Promise(resolve => setImmediate(resolve))

function createHarness(t, options = {}) {
  const states = [], ended = [], errors = [], calls = []
  const account = { configured: true, connected: true, ...options.account }
  const messages = new Set()
  const popup = { closed: false, location: { replace(url) { this.href = url } }, close() { this.closed = true } }
  const h = { playCalls: 0, pauses: 0, resumes: 0, activations: 0 }
  const win = { location: { origin: 'https://music.example.test' }, open: () => popup,
    addEventListener: (_, cb) => messages.add(cb), removeEventListener: (_, cb) => messages.delete(cb) }
  class Player {
    events = new Map()
    constructor(config) { this.config = config; h.player = this }
    addListener(key, cb) { this.events.set(key, cb) }
    removeListener(key) { this.events.delete(key) }
    async connect() { this.events.get('ready')({ device_id: 'browser-device' }); return true }
    disconnect() { this.disconnected = true }
    activateElement() { h.activations++ }
    async getCurrentState() { return this.current }
    async pause() { h.pauses++; this.current.paused = true }
    async resume() { h.resumes++; this.current.paused = false }
    async seek(ms) { this.current.position = ms }
    async setVolume(volume) { this.volume = volume }
  }
  async function playback(opts) {
    ++h.playCalls
    if (h.block) await h.block
    if (h.playError) throw h.playError
    const { deviceId, spotifyUri } = JSON.parse(opts.body)
    assert.equal(deviceId, 'browser-device')
    if (!options.startSilently) {
      h.player.current = { paused: false, position: 1000, duration: 150000, track_window: { current_track: { uri: spotifyUri } } }
    }
    return { ok: true }
  }
  async function request(path, opts) {
    calls.push(path)
    if (path === '/spotify/status') return { ...account }
    if (path === '/spotify/authorize') return { authorizeUrl: 'https://accounts.spotify.com/authorize?state=fixture' }
    if (path === '/spotify/token') return h.tokenResponse ?? { accessToken: 'fixture-bearer', expiresIn: 3600 }
    if (path === '/spotify/disconnect') { account.connected = false; return { ok: true } }
    if (path === '/spotify/play') return playback(opts)
    throw Error(path)
  }
  h.client = createSpotifyClient({ request, windowObject: win, documentObject: {}, loadSdk: async () => { await h.sdkReady; return { Player } },
    onState: value => states.push(value), onEnd: value => ended.push(value), onError: error => errors.push(error) })
  t.after(() => h.client.dispose())
  return Object.assign(h, { calls, errors, states, ended, account, popup, send(overrides = {}) {
    for (const cb of messages) cb({ origin: win.location.origin, source: popup,
      data: { type: 'oboro-spotify-auth', success: true }, ...overrides })
  } })
}

test('SDK confirms playback, preserves pause position, resumes locally and handles end', async t => {
  const h = createHarness(t)
  await h.client.connect()
  assert.deepEqual(await h.client.play(a), { started: true, waiting: false })
  await h.client.seek(30.5)
  await h.client.pause()
  assert.equal(h.client.getState().elapsed, 30.5)
  assert.equal(h.client.getState().paused, true)
  assert.equal(h.ended.length, 0)
  await h.client.resume()
  assert.equal(h.client.getState().paused, false)
  assert.equal(h.resumes, 1)
  assert.equal(h.playCalls, 1)
  await h.client.setVolume(.25)
  assert.equal(h.player.volume, .25)
  h.player.current = { ...h.player.current, paused: true, position: h.player.current.duration }
  h.player.events.get('player_state_changed')()
  await flush()
  assert.equal(h.ended[0].reason, 'end')
  assert.equal(h.client.getState().elapsed, 150)
})

test('a delayed B command or stop cannot silence the latest A', async t => {
  const h = createHarness(t)
  await h.client.connect()
  await h.client.play(a)
  const delayed = Promise.withResolvers()
  h.block = delayed.promise
  const middle = h.client.play(b)
  await flush()
  const stop = h.client.stop()
  const latest = h.client.play(a)
  delayed.resolve()
  assert.deepEqual(await middle, { started: false, cancelled: true })
  await stop
  assert.equal((await latest).started, true)
  assert.equal(h.client.getState().track.spotifyUri, a.spotifyUri)
  assert.equal(h.client.getState().paused, false)
  assert.equal(h.pauses, 0)
})

test('awaits a user gesture after login and readiness, and recognizes only its own popup', async t => {
  const h = createHarness(t, { account: { connected: false } })
  const login = h.client.login()
  await flush()
  assert.match(h.popup.location.href, /^https:\/\/accounts\.spotify\.com\/authorize/)
  h.send({ source: {} })
  h.send({ origin: 'https://another.example.test' })
  assert.equal(h.popup.closed, false)
  h.account.connected = true
  h.send()
  assert.equal((await login).requiresGesture, true)
  assert.equal(h.playCalls, 0)
  assert.equal((await h.client.play(b)).started, true)
  assert.equal(h.client.getState().track.spotifyUri, spotifyTrackUri(b))
  await h.client.disconnect()
  assert.equal(h.account.connected, false)
  assert.equal(h.player.disconnected, true)
})

test('successful start request alone does not report that the SDK is playing', async t => {
  const h = createHarness(t, { startSilently: true })
  await h.client.connect()
  assert.deepEqual(await h.client.play(a), { started: false, waiting: true })
  assert.equal(h.client.getState().paused, true)
  assert.equal(h.ended.length, 0)
})

test('SDK surfaces unavailable credentials, unavailable SDK devices and revoked grants', async t => {
  const disabled = createHarness(t, { account: { configured: false } })
  await assert.rejects(disabled.client.connect(), { code: 'not_configured' })
  const h = createHarness(t)
  await h.client.connect()
  await h.client.play(a)
  h.player.events.get('not_ready')({ device_id: 'browser-device' })
  assert.equal(h.ended.at(-1).reason, 'device_lost')
  await h.client.connect()
  h.playError = Object.assign(Error('Reconnect Spotify'), { code: 'spotify_reconnect_required' })
  await assert.rejects(h.client.play(b), { code: 'spotify_reconnect_required' })
  assert.equal(h.player.disconnected, true)
  assert.equal(h.errors.at(-1).code, 'spotify_reconnect_required')
})

test('SDK loader retries a failed first script and shares the active load', async () => {
  const win = {}, scripts = []
  let active
  const doc = {
    querySelector: () => active,
    createElement() {
      const listeners = new Map()
      return { addEventListener: (key, cb) => listeners.set(key, cb), removeEventListener: key => listeners.delete(key),
        remove() { active = undefined }, fail() { listeners.get('error')() } }
    },
    head: { appendChild(script) { scripts.push(script); active = script } },
  }
  const failed = loadSpotifySdk(win, doc)
  active.fail()
  await assert.rejects(failed, { code: 'sdk_load_failed' })
  const pending = loadSpotifySdk(win, doc)
  assert.equal(loadSpotifySdk(win, doc), pending)
  assert.equal(scripts.length, 2)
  assert.equal(active.src, 'https://sdk.scdn.co/spotify-player.js')
  win.Spotify = { Player: class {} }
  win.onSpotifyWebPlaybackSDKReady()
  assert.equal(await pending, win.Spotify)
})

test('a relinked track is accepted and an inherited repeat ends the one-track audition', async t => {
  const h = createHarness(t)
  await h.client.connect()
  await h.client.play(a)
  const current = h.player.current
  current.track_window.current_track = { uri: spotifyTrackUri(b), linked_from: { uri: a.spotifyUri } }
  current.position = current.duration - 1000
  h.player.events.get('player_state_changed')()
  await flush()
  assert.equal(h.client.getState().elapsed, 149)
  assert.deepEqual(h.ended, [])

  current.position = 1000
  h.player.events.get('player_state_changed')()
  await flush()
  assert.deepEqual(h.ended.map(event => event.reason), ['end'])
  assert.equal(h.pauses, 1)
})

test('concurrent SDK token requests share a fetch and disposal rejects its late result', async t => {
  const h = createHarness(t)
  await h.client.connect()
  const response = Promise.withResolvers()
  h.tokenResponse = response.promise
  const received = []

  h.player.config.getOAuthToken(value => received.push(value))
  h.player.config.getOAuthToken(value => received.push(value))
  await flush()
  assert.equal(h.calls.filter(path => path === '/spotify/token').length, 1)

  h.client.dispose()
  response.resolve({ accessToken: 'expired-session-token', expiresIn: 3600 })
  await flush()

  assert.deepEqual(received, [])
  assert.deepEqual(h.errors, [])
  assert.equal(h.player.disconnected, true)
})

test('disconnect during SDK loading cannot recreate the previous device', async t => {
  const h = createHarness(t)
  const sdk = Promise.withResolvers()
  h.sdkReady = sdk.promise
  const connecting = h.client.connect()
  await flush()

  await h.client.disconnect()
  sdk.resolve()

  await assert.rejects(connecting, { code: 'cancelled' })
  assert.equal(h.player, undefined)
  assert.equal(h.client.getState().deviceId, null)
  assert.deepEqual(h.errors, [])
})
