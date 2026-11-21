import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MIME_TYPES, CONTENT_POLICY } from '../constants/server.mjs'
import { fail } from './http.mjs'

const directory = fileURLToPath(new URL('../public/', import.meta.url))

export async function serveAsset(req, res, pathname) {
  const path = pathname === '/' ? 'index.html' : pathname.slice(1)
  if (
    req.method !== 'GET' ||
    !/^(?:[a-z-]+\/)*[a-z-]+\.(?:html|js|css)$/.test(path)
  )
    throw fail(404, 'Not found')
  const bytes = await readFile(join(directory, path)).catch(() => {
    throw fail(404, 'Not found')
  })
  res.setHeader('Content-Security-Policy', CONTENT_POLICY)
  res.setHeader('Content-Type', MIME_TYPES[extname(path)])
  res.end(bytes)
}
