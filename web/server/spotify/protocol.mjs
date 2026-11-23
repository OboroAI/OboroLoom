// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import { createHash, randomBytes } from 'node:crypto'

import { COOKIE } from '../../constants/spotify.mjs'
export { API, COOKIE, SCOPES } from '../../constants/spotify.mjs'
export const random = () => randomBytes(32).toString('base64url')
export const hash = value => createHash('sha256').update(value).digest('hex')
export const fail = (status, reason) =>
  Object.assign(new Error(reason), { status, reason })
export const secretString = value =>
  typeof value === 'string' && value.length > 0 && value.length <= 16384
export const plain = value =>
  value && typeof value === 'object' && !Array.isArray(value)

export function originsFrom(value) {
  const values = Array.isArray(value)
    ? value
    : String(value || '')
        .split(/[\s,]+/)
        .filter(Boolean)
  return new Set(
    values.map(value => {
      const url = new URL(value)
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== '/'
      )
        throw new Error(
          'Spotify playback origins must be HTTPS origins without paths.',
        )
      return url.origin
    }),
  )
}

export function browserCookie(req) {
  const entries = String(req.headers.cookie || '')
    .split(';')
    .map(value => value.trim())
    .filter(value => value.startsWith(COOKIE + '='))
  const value = entries.length === 1 ? entries[0].slice(COOKIE.length + 1) : ''
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : ''
}

export function reply(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  })
  res.end(JSON.stringify(value))
}

export async function body(req, optional = false) {
  if (Number(req.headers['content-length']) > 4096)
    throw fail(413, 'body_too_large')
  let size = 0
  const parts = []
  const timer = setTimeout(
    () => req.destroy(fail(408, 'request_timeout')),
    10000,
  )
  timer.unref?.()
  try {
    for await (const chunk of req) {
      size += Buffer.byteLength(chunk)
      if (size > 4096) throw fail(413, 'body_too_large')
      parts.push(Buffer.from(chunk))
    }
  } finally {
    clearTimeout(timer)
  }
  if (!size && optional) return {}
  if (
    !/^application\/json(?:\s*;|$)/i.test(
      String(req.headers['content-type'] || ''),
    )
  )
    throw fail(415, 'json_required')
  try {
    const value = JSON.parse(Buffer.concat(parts).toString())
    if (!plain(value)) throw new Error()
    return value
  } catch {
    throw fail(400, 'invalid_json')
  }
}

export function callbackPage(res, origin, error) {
  const nonce = random(),
    message = {
      type: 'oboro-spotify-auth',
      success: !error,
      ...(error ? { error } : {}),
    }
  const script = origin
    ? `if(window.opener){window.opener.postMessage(${JSON.stringify(message)},${JSON.stringify(origin)});}window.close();`
    : ''
  res.writeHead(error ? 400 : 200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`,
  })
  res.end(
    `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Spotify</title><p>${error ? 'Не удалось подключить Spotify. Вернитесь в Oboro Loom и повторите вход.' : 'Spotify подключён. Можно вернуться в Oboro Loom.'}</p><script nonce="${nonce}">${script}</script></html>`,
  )
}
