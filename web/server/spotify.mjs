// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import { createHash, randomBytes } from 'node:crypto'
import { openCredentials } from './spotify/credentials.mjs'
import { spotifyTransport } from './spotify/transport.mjs'
import { API, COOKIE, SCOPES, random, hash, fail, secretString, plain,
  originsFrom, browserCookie, reply, body, callbackPage } from './spotify/protocol.mjs'

import { SPOTIFY_METHODS } from '../constants/spotify.mjs'

function requireOwner(owner) {
  if (typeof owner !== 'string' || !owner || owner.length > 300) throw fail(401, 'login_required')
}

export function createSpotifyPlayback({
  fetchImpl = fetch,
  clientId = process.env.OBORO_SPOTIFY_CLIENT_ID || '',
  clientSecret = process.env.OBORO_SPOTIFY_CLIENT_SECRET || '',
  cacheDir = '',
  allowedOrigins = [],
  // A clock injection keeps expiry tests offline without exposing a test HTTP route.
  now = Date.now,
} = {}) {
  const origins = originsFrom(allowedOrigins)
  const configured = Boolean(clientId && clientSecret && cacheDir && origins.size)
  const states = new Map(), access = new Map(), locks = new Map(), rates = new Map()
  const binding = (owner, browser) => hash(JSON.stringify([owner, browser]))
  function originFor(req, requireOrigin = false) {
    const host = req.headers.host
    if (typeof host !== 'string' || !origins.has(`https://${host}`))
      throw fail(403, 'origin_not_allowed')
    const origin = `https://${host}`
    if ((requireOrigin && !req.headers.origin) || (req.headers.origin && req.headers.origin !== origin))
      throw fail(403, 'origin_not_allowed')
    if (req.headers['sec-fetch-site'] === 'cross-site' && req.headers.origin) throw fail(403, 'origin_not_allowed')
    return origin
  }
  function prune() {
    for (const [id, state] of states) if (state.expiresAt <= now()) states.delete(id)
    for (const [id, token] of access) if (token.expiresAt <= now()) access.delete(id)
    for (const [id, rate] of rates) if (rate.until <= now()) rates.delete(id)
  }
  function rateLimit(key, limit = 60) {
    let rate = rates.get(key)
    if (!rate || rate.until <= now()) {
      if (rates.size >= 2000) throw fail(429, 'too_many_requests')
      rate = { count: 0, until: now() + 60000 }; rates.set(key, rate)
    }
    if (++rate.count > limit) throw fail(429, 'too_many_requests')
  }
  async function locked(key, action) {
    const previous = locks.get(key) || Promise.resolve()
    const pending = previous.catch(() => {}).then(action)
    locks.set(key, pending)
    try { return await pending } finally { if (locks.get(key) === pending) locks.delete(key) }
  }
  const { read, write, remove: erase } = openCredentials(cacheDir, clientSecret, clientId)
  async function remove(key) {
    await erase(key)
    access.delete(key)
  }
  const { spotify, exchange } = spotifyTransport(fetchImpl, clientId)
  function remember(key, result) {
    if (!access.has(key) && access.size >= 1000) access.delete(access.keys().next().value)
    const token = { accessToken: result.access_token, expiresAt: now() + result.expires_in * 1000 }
    access.set(key, token)
    return token
  }
  async function token(key, force = false) {
    const current = access.get(key)
    if (!force && current && current.expiresAt > now() + 45000) return current
    const record = await read(key)
    if (!record) throw fail(401, 'spotify_not_connected')
    let result
    try { result = await exchange({ grant_type: 'refresh_token', refresh_token: record.refreshToken }) }
    catch (error) {
      if (['spotify_reconnect_required', 'spotify_missing_scopes'].includes(error.reason)) await remove(key)
      throw error
    }
    if (result.refresh_token !== undefined) {
      if (!secretString(result.refresh_token)) throw fail(502, 'spotify_invalid_response')
      await write(key, { ...record, refreshToken: result.refresh_token })
    }
    return remember(key, result)
  }
  function checkState(req, url, owner, origin) {
    const id = url.searchParams.get('state')
    const browser = browserCookie(req)
    const state = states.get(id)
    if (url.searchParams.getAll('state').length !== 1 || !state || !browser || state.browser !== browser || state.key !== binding(owner, browser) ||
      state.origin !== origin || state.expiresAt <= now()) throw fail(400, 'oauth_state_invalid')
    return {id, state}
  }
  async function callback(req, res, url, owner) {
    let origin
    try {
      if (req.method !== 'GET') throw fail(405, 'method_not_allowed')
      requireOwner(owner)
      if (!configured) throw fail(503, 'spotify_not_configured')
      origin = originFor(req)
      const {id, state} = checkState(req, url, owner, origin)
      states.delete(id) // One use, including a rejected authorization or failed exchange.
      if (url.searchParams.has('error')) throw fail(400, 'spotify_authorization_denied')
      const code = url.searchParams.get('code')
      if (url.searchParams.getAll('code').length !== 1 || !secretString(code)) throw fail(400, 'oauth_code_missing')
      await locked(state.key, async () => {
        const result = await exchange({ grant_type: 'authorization_code', code, redirect_uri: state.redirectUri, code_verifier: state.verifier })
        if (!secretString(result.refresh_token)) throw fail(502, 'spotify_invalid_response')
        const profile = await spotify('https://api.spotify.com/v1/me', { headers: { Authorization: `Bearer ${result.access_token}` } })
        if (!plain(profile)) throw fail(502, 'spotify_invalid_response')
        // Dev Mode removed /me.product in February 2026. An absent field is
        // unknown, not Free; SDK account_error/playback still enforce Premium.
        if (profile.product === 'free' || profile.product === 'open') throw fail(403, 'spotify_premium_required')
        await write(state.key, { refreshToken: result.refresh_token, connectedAt: now() })
        remember(state.key, result)
      })
      callbackPage(res, origin)
    } catch (error) { callbackPage(res, origin, error.reason || 'spotify_connection_failed') }
    return true
  }
  function clearStates(key) {
    for (const [id, state] of states) if (state.key === key) states.delete(id)
  }

  async function authorize(req, res, owner, browser, origin, redirectUri) {
    await body(req, true)
    rateLimit('authorize:' + hash(owner), 10)
    if (states.size >= 1000) throw fail(429, 'too_many_requests')
    const device = browser || random()
    const key = binding(owner, device)
    clearStates(key)
    const state = random()
    const verifier = randomBytes(48).toString('base64url')
    states.set(state, { key, browser: device, origin, redirectUri, verifier, expiresAt: now() + 600000 })
    if (!browser) res.setHeader('Set-Cookie', `${COOKIE}=${device}; Path=/; HttpOnly; Secure; SameSite=Lax`)
    const params = new URLSearchParams({
      client_id: clientId, response_type: 'code', redirect_uri: redirectUri, scope: SCOPES, state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    })
    return { authorizeUrl: 'https://accounts.spotify.com/authorize?' + params }
  }

  async function status(key, redirectUri) {
    const result = { configured, connected: false, redirectUri }
    if (!configured) return { ...result, reason: 'spotify_not_configured' }
    const record = key && await locked(key, () => read(key))
    if (!record) return { ...result, reason: 'spotify_not_connected' }
    return { ...result, connected: true, expiresAt: access.get(key)?.expiresAt }
  }

  async function play(key, { deviceId, spotifyUri }) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(deviceId ?? '') || !/^spotify:track:[A-Za-z0-9]{22}$/.test(spotifyUri ?? '') ||
        typeof deviceId !== 'string' || typeof spotifyUri !== 'string') throw fail(400, 'invalid_playback_target')
    const url = 'https://api.spotify.com/v1/me/player/play?' + new URLSearchParams({ device_id: deviceId })
    const send = value => spotify(url, { method: 'PUT',
      headers: { Authorization: `Bearer ${value.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ uris: [spotifyUri] }),
    })
    try { await send(await token(key)) } catch (error) {
      if (error.reason !== 'spotify_unauthorized') throw error
      await send(await token(key, true))
    }
    return { ok: true }
  }

  async function disconnect(key) {
    if (key) {
      clearStates(key)
      await locked(key, () => remove(key))
    }
    return { ok: true }
  }

  async function respond(route, req, res, owner, origin) {
    const browser = browserCookie(req)
    const key = browser ? binding(owner, browser) : ''
    const redirectUri = origin + API + '/callback'
    if (route === '/status') return status(key, redirectUri)
    if (!configured) throw fail(503, 'spotify_not_configured')
    if (route === '/authorize') return authorize(req, res, owner, browser, origin, redirectUri)
    if (route === '/disconnect') return disconnect(key)
    if (!key) throw fail(401, 'spotify_not_connected')
    const input = await body(req, route === '/token')
    if (route === '/play') return locked(key, () => play(key, input))
    const value = await locked(key, () => token(key))
    return { accessToken: value.accessToken, expiresIn: Math.max(0, Math.floor((value.expiresAt - now()) / 1000)) }
  }

  async function handle(req, res, { owner } = {}) {
    let url
    try { url = new URL(req.url, 'https://local') } catch { return false }
    if (url.pathname !== API && !url.pathname.startsWith(API + '/')) return false
    prune()
    if (url.pathname === API + '/callback') return callback(req, res, url, owner)
    try {
      requireOwner(owner)
      const origin = originFor(req, req.method !== 'GET')
      const route = url.pathname.slice(API.length)
      if (!Object.hasOwn(SPOTIFY_METHODS, route)) throw fail(404, 'not_found')
      if (req.method !== SPOTIFY_METHODS[route]) throw fail(405, 'method_not_allowed')
      rateLimit('owner:' + hash(owner))
      reply(res, 200, await respond(route, req, res, owner, origin))
    } catch (error) {
      reply(res, error.status || 500, { error: error.reason || 'spotify_playback_failed' })
    }
    return true
  }
  return { handle }
}
