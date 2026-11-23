import { setTimeout as delay } from 'node:timers/promises'
import {
  APPLICATION_AGENT,
  JSON_BYTE_LIMIT,
  PROVIDER_TIMEOUT,
} from '../constants/providers.mjs'

export function apiUrl(base, path, params = {}) {
  const url = new URL(path, base)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null)
      url.searchParams.set(key, String(value))
  }

  return url
}

async function readBody(response, label, limit, signal) {
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error(`${label}: HTTP ${response.status}`)
  }

  const reader = response.body.getReader()
  let size = 0
  const chunks = []
  try {
    if (Number(response.headers.get('content-length')) > limit)
      throw new Error(`${label}: response too large`)
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > limit) throw new Error(`${label}: response too large`)
      chunks.push(value)
    }
    signal.throwIfAborted()
    return Buffer.concat(chunks, size)
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export function createTransport(
  label,
  { fetchImpl = fetch, timeoutMs = PROVIDER_TIMEOUT } = {},
) {
  async function bytes(
    url,
    { signal, limit = JSON_BYTE_LIMIT, headers, ...init } = {},
  ) {
    signal?.throwIfAborted()
    const timeout = AbortSignal.timeout(timeoutMs)
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
    let response
    try {
      response = await fetchImpl(url, {
        ...init,
        headers: { 'User-Agent': APPLICATION_AGENT, ...headers },
        redirect: 'manual',
        signal: combined,
      })
    } catch {
      signal?.throwIfAborted()
      throw new Error(`${label}: request timed out or network unavailable`)
    }
    return readBody(response, label, limit, combined)
  }

  return {
    bytes,
    async json(url, options) {
      const body = await bytes(url, options)
      try {
        return JSON.parse(body.toString())
      } catch {
        throw new Error(`${label}: invalid JSON response`)
      }
    },
  }
}

export function createRateGate(interval) {
  let previous = Promise.resolve()
  let next = 0
  return function wait(signal) {
    const turn = previous.then(async () => {
      signal?.throwIfAborted()
      if (next > Date.now())
        await delay(next - Date.now(), undefined, { signal })
      next = Date.now() + interval
    })
    previous = turn.catch(() => {})
    return turn
  }
}

export function publicLink(value, hosts) {
  try {
    const url = new URL(value)
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      (!hosts || hosts.includes(url.hostname))
    )
      return url.href
  } catch {}
}
