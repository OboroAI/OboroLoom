import { createHash, timingSafeEqual } from 'node:crypto'
import { fail, sameOrigin } from './http.mjs'

const digest = s => createHash('sha256').update(s).digest()

export function validateHost({ host, users, publicOrigin }) {
  const local = ['127.0.0.1', '::1', 'localhost'].includes(host)
  if (local && !users && !publicOrigin) return
  if (!users || !publicOrigin?.startsWith('https://'))
    throw Error('Self-hosted mode requires HTTPS publicOrigin and a users file')
  const origin = new URL(publicOrigin)
  if (origin.origin !== publicOrigin)
    throw Error('Use the exact public HTTPS origin without a path')
  const profiles = Object.values(users)
  if (
    !profiles.length ||
    profiles.some(
      p =>
        !p ||
        typeof p.password !== 'string' ||
        p.password.length < 16 ||
        (!p.catalog && !p.providerFile),
    )
  )
    throw Error(
      'Each web user needs a library and a password of at least 16 characters',
    )
}
export function authenticate(users, req) {
  if (!users) return 'local'
  const header = req.headers.authorization
  if (!header?.startsWith('Basic ')) return
  const credentials = Buffer.from(header.slice(6), 'base64').toString()
  const separator = credentials.indexOf(':')
  if (separator < 1) return
  const owner = credentials.slice(0, separator)
  const profile = Object.hasOwn(users, owner) && users[owner]
  if (
    profile &&
    timingSafeEqual(
      digest(profile.password),
      digest(credentials.slice(separator + 1)),
    )
  )
    return owner
}
export function requireOwner({ req, res, origin, users, pathname }) {
  const publicNavigation =
    req.method === 'GET' &&
    ['/', '/api/discovery/spotify/callback'].includes(pathname)
  if (
    req.headers.host !== new URL(origin).host ||
    (!publicNavigation && !sameOrigin(req, origin))
  )
    throw fail(403, 'Origin is not allowed')
  const owner = authenticate(users, req)
  if (owner) return owner
  res.setHeader(
    'WWW-Authenticate',
    'Basic realm="Oboro Music", charset="UTF-8"',
  )
  throw fail(401, 'Sign in to your library')
}
