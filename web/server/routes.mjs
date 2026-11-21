import { HTTP_LIMITS } from '../constants/server.mjs'
import { trackSnapshot } from '../../src/history.mjs'
import { smartQueue } from '../../src/smart-queue.mjs'
import { body, fail, json } from './http.mjs'
import { serveAudio } from './library.mjs'

export async function routeApi({ req, res, url, owner, ctx, jobs, devices }) {
  const pathname = url.pathname,
    action = req.method + ' ' + pathname
  if (action === 'GET /api/setup')
    return json(res, {
      owner,
      audio: Boolean(ctx.analyzer),
      devices,
      providers: ctx.suite.status(),
      scrobbling: ctx.scrobbler.enabled,
    })
  switch (action) {
    case 'GET /api/library':
      return browse(ctx, res, url.searchParams)
    case 'GET /api/history':
      return json(res, await ctx.history.list())
    case 'GET /api/likes':
      return json(res, await ctx.history.likes())
    case 'POST /api/rate':
      return json(res, await ctx.history.rate(await body(req)))
    case 'DELETE /api/rate':
      return json(res, await ctx.history.removeRating(await body(req)))
    case 'POST /api/providers/check': {
      const { provider } = await body(req)
      return json(res, await ctx.suite.check(provider, {}))
    }
    case 'GET /api/stream':
    case 'GET /api/wave':
      return audioResponse({ req, res, ctx, url, pathname })
    case 'GET /api/enrich': {
      const id = url.searchParams.get('id')
      const track = (await ctx.tracks.get(id)) ?? (await ctx.findShown(id))
      if (!track) throw fail(404, 'Unknown recording')
      return json(res, await ctx.suite.enrich(track, {}))
    }
  }
  if (pathname.startsWith('/api/listen') || pathname === '/api/queue')
    return playback({ req, res, ctx, action })
  if (
    pathname === '/api/models' ||
    pathname === '/api/index' ||
    pathname.startsWith('/api/jobs')
  )
    return searchJobs({ req, res, ctx, action, pathname, owner, jobs })
  throw fail(404, 'Not found')
}

async function searchJobs({ req, res, ctx, action, pathname, owner, jobs }) {
  if (action === 'GET /api/models') {
    if (!ctx.analyzer) throw fail(400, 'Audio analysis is disabled')
    const { models, device, decoderAvailable } = await ctx.analyzer.health()
    return json(res, { models, device, decoderAvailable })
  }
  if (action === 'POST /api/index') {
    const { model } = await body(req)
    return json(
      res,
      jobs.start(owner, options => ctx.index(model, options)),
      202,
    )
  }
  if (action === 'POST /api/jobs') {
    const input = await body(req)
    if (typeof input.text !== 'string' && typeof input.referenceId !== 'string')
      throw fail(400, 'Enter a description or choose a reference')
    return json(
      res,
      jobs.start(owner, options => ctx.search(input, options)),
      202,
    )
  }
  if (/^\/api\/jobs\/[\da-f-]{36}$/.test(pathname)) {
    const id = pathname.split('/').pop()
    if (req.method === 'GET') return json(res, jobs.status(owner, id))
    if (req.method === 'DELETE') return json(res, jobs.cancel(owner, id))
  }
  throw fail(405, 'Method not allowed')
}

async function playback({ req, res, ctx, action }) {
  if (action === 'GET /api/listen/accounts')
    return json(res, ctx.scrobbler.accounts())
  if (action === 'POST /api/listen/accounts') {
    const { provider, action: verb, token } = await body(req)
    return json(res, await ctx.scrobbler.connect(provider, verb, token))
  }
  if (action === 'POST /api/listen') {
    const event = await body(req)
    const track = await ctx.tracks.get(event.trackId)
    if (!track) throw fail(404, 'Unknown library recording')
    return json(res, await ctx.scrobbler.submit({ ...event, track }))
  }
  if (action === 'POST /api/queue') {
    const { referenceId, queued = [], similar = [] } = await body(req)
    const reference = await ctx.tracks.get(referenceId)
    if (!reference) throw fail(404, 'Unknown library recording')
    const tracks = (
      await ctx.tracks.browse({ limit: 10000, kind: 'track' })
    ).filter(t => t.canPreview ?? t.hasAudio)
    const queue = smartQueue({
      reference,
      tracks,
      queued,
      similar,
      excluded: await ctx.history.exclusions({ hideKnown: true }),
      history: await ctx.history.likes(),
    })
    return json(
      res,
      queue.map(item => ({ ...item, track: trackSnapshot(item.track) })),
    )
  }
  throw fail(404, 'Not found')
}

async function browse(ctx, res, params) {
  const id = params.get('id')
  const tracks = id
    ? [await ctx.tracks.get(id)].filter(Boolean)
    : await ctx.tracks.browse({
        query: params.get('q') || '',
        kind: params.get('kind') || 'track',
        limit: 100,
      })
  return json(res, tracks.map(trackSnapshot))
}
const mediaTasks = new WeakMap()
async function audioResponse({ req, res, ctx, url, pathname }) {
  const active = mediaTasks.get(ctx) ?? 0
  if (active >= HTTP_LIMITS.mediaTasks)
    throw fail(429, 'Too many media requests')
  mediaTasks.set(ctx, active + 1)
  try {
    const id = url.searchParams.get('id')

    const controller = new AbortController()
    res.once('close', () => controller.abort())
    if (url.searchParams.has('start') !== url.searchParams.has('end'))
      throw fail(400, 'A fragment needs both boundaries')
    const fragment = url.searchParams.has('start')
      ? {
          startSeconds: Number(url.searchParams.get('start')),
          endSeconds: Number(url.searchParams.get('end')),
        }
      : undefined
    return await serveAudio({
      req,
      res,
      kind: pathname.slice(5),
      id,
      fragment,
      context: ctx,
      signal: controller.signal,
    })
  } finally {
    mediaTasks.set(ctx, mediaTasks.get(ctx) - 1)
  }
}
