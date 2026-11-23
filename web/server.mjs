import { createServer } from 'node:http'
import { authenticate, requireOwner, validateHost } from './server/access.mjs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { serveAsset } from './server/assets.mjs'
import { demoCatalog } from './server/demo.mjs'
import { routeApi } from './server/routes.mjs'
import { createContext } from './server/context.mjs'
import { createJobs } from './server/jobs.mjs'
import { attachDevices } from './server/devices.mjs'
import { createSpotifyPlayback } from './server/spotify.mjs'
import { createScrobbler } from './server/scrobble.mjs'
import { json } from './server/http.mjs'
import { ownerDirectory } from '../src/history/database.mjs'

export async function startWeb({
  host = '127.0.0.1',
  port = 8787,
  publicOrigin,
  users,
  catalog,
  stateDirectory = join(homedir(), '.oboro-loom'),
  providerFile,
  devices = false,
  audio = true,
  analyzerOptions,
  contextFactory = createContext,
} = {}) {
  validateHost({ host, users, publicOrigin })
  const contexts = new Map(),
    jobs = createJobs()
  const origin = () =>
    publicOrigin ??
    `http://${host.includes(':') ? '[' + host + ']' : host}:${server.address().port}`
  const spotify = createSpotifyPlayback({
    cacheDir: stateDirectory,
    allowedOrigins: publicOrigin?.startsWith('https://') ? [publicOrigin] : [],
  })

  function getContext(owner) {
    if (!contexts.has(owner)) {
      const profile = users?.[owner] ?? { catalog, providerFile }
      const pending = Promise.resolve(
        !users && !profile.catalog && !providerFile
          ? demoCatalog(stateDirectory)
          : profile.catalog,
      )
        .then(catalog =>
          contextFactory({
            ...profile,
            catalog,
            owner,
            stateDirectory,
            audio,
            analyzerOptions,
          }),
        )
        .then(ctx => ({
          ...ctx,
          scrobbler: createScrobbler({
            directory: ownerDirectory(stateDirectory, owner),
            config: ctx.config?.scrobbling,
          }),
        }))
      contexts.set(owner, pending)
      pending.catch(() => contexts.delete(owner))
    }
    return contexts.get(owner)
  }

  async function route(req, res) {
    const url = new URL(req.url, origin()),
      pathname = url.pathname
    const owner = requireOwner({ req, res, origin: origin(), users, pathname })
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cache-Control', 'private, no-store')
    if (pathname.startsWith('/api/discovery/spotify/')) {
      if (!publicOrigin?.startsWith('https://') && pathname.endsWith('/status'))
        return json(res, { configured: false, connected: false })
      return spotify.handle(req, res, { owner })
    }
    if (!pathname.startsWith('/api/')) return serveAsset(req, res, pathname)
    return routeApi({
      req,
      res,
      url,
      owner,
      ctx: await getContext(owner),
      jobs,
      devices,
    })
  }

  const server = createServer(
    { requestTimeout: 15000, headersTimeout: 10000 },
    (req, res) =>
      route(req, res).catch(error => {
        if (res.headersSent || res.destroyed) return res.destroy()
        const status = error.status || (error instanceof TypeError ? 400 : 500)
        json(
          res,
          {
            error:
              status >= 500
                ? 'Request failed. Check the library and server configuration.'
                : error.message,
          },
          status,
        )
      }),
  )
  const closeBridge =
    devices &&
    attachDevices(server, {
      origin,
      authenticate: req => authenticate(users, req),
    })
  await new Promise((ok, no) => server.once('error', no).listen(port, host, ok))
  return {
    origin: origin(),
    port: server.address().port,
    async close() {
      jobs.close()
      if (closeBridge) closeBridge()
      server.closeAllConnections()
      await new Promise(ok => server.close(ok))
      await Promise.all(
        [...contexts.values()].map(async p => {
          const ctx = await p
          await ctx.close()
          await ctx.scrobbler.close()
        }),
      )
    },
  }
}
if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const file = process.env.OBORO_WEB_USERS
  const web = await startWeb({
    catalog: process.env.OBORO_LOOM_CATALOG || process.argv[2],
    providerFile: process.env.OBORO_PROVIDERS_FILE,
    users: file ? JSON.parse(await readFile(file, 'utf8')) : undefined,
    host: process.env.OBORO_WEB_HOST,
    port: Number(process.env.OBORO_WEB_PORT || 8787),
    publicOrigin: process.env.OBORO_WEB_ORIGIN,
    stateDirectory: process.env.OBORO_STATE_DIR,
    audio: process.env.OBORO_WEB_AUDIO !== '0',
    devices: process.env.OBORO_WEB_DEVICES === '1',
  })
  console.log('Oboro Loom ·', web.origin)
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => void web.close())
}
