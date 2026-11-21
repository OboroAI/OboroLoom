import { HTTP_LIMITS } from '../constants/server.mjs'

export const fail = (status, message) =>
  Object.assign(new Error(message), { status })
export function json(res, value, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify(value))
}
export async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw fail(415, 'Expected JSON')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > HTTP_LIMITS.body) throw fail(413, 'Request is too large')
    chunks.push(chunk)
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks))
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object')
      throw Error()
    return parsed
  } catch {
    throw fail(400, 'Invalid JSON object')
  }
}
export function sameOrigin(req, origin) {
  return (
    req.headers.host === new URL(origin).host &&
    (!req.headers.origin || req.headers.origin === origin) &&
    (!req.headers['sec-fetch-site'] ||
      req.headers['sec-fetch-site'] !== 'cross-site')
  )
}
