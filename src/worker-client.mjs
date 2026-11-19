import { setTimeout as delay } from 'node:timers/promises'

const MAX_RESPONSE = 2 * 1024 * 1024

async function readJson(response) {
  if (!response.body) throw new Error('Empty worker response')
  const reader = response.body.getReader()
  const parts = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.length
      if (size > MAX_RESPONSE) throw new Error('Worker response exceeds the size limit')
      parts.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return JSON.parse(Buffer.concat(parts, size).toString('utf8'))
}

export function createWorkerClient({
  origin = `http://localhost:${process.env.OBORO_WORKER_PORT || 8765}`,
  token = process.env.OBORO_WORKER_TOKEN,
  fetchImpl = fetch,
} = {}) {
  const base = new URL(origin)
  if (base.protocol !== 'http:' || base.hostname !== 'localhost' || base.username || base.password ||
      base.pathname !== '/' || base.search || base.hash)
    throw new TypeError('Worker origin must be an HTTP localhost origin')
  if (typeof token !== 'string' || !/^[!-~]{24,}$/.test(token))
    throw new TypeError('OBORO_WORKER_TOKEN must contain at least 24 non-whitespace ASCII characters')

  async function request(endpoint, { body, contentType, signal } = {}) {
    for (let attempt = 0;; attempt++) {
      signal?.throwIfAborted()
      const timeout = AbortSignal.timeout(body === undefined ? 3500 : 900000)
      const response = await fetchImpl(new URL(endpoint, base), {
        method: body === undefined ? 'GET' : 'POST',
        headers: { Authorization: `Bearer ${token}`, ...(contentType && { 'Content-Type': contentType }) },
        redirect: 'error',
        body,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
      if (response.status === 429 && attempt < 60) {
        await response.body?.cancel().catch(() => {})
        await delay(2000, undefined, { signal })
        continue
      }
      const result = await readJson(response)
      if (!response.ok || result.error)
        throw Object.assign(new Error(result.error?.message || `Worker HTTP ${response.status}`), { status: response.status })
      return result
    }
  }

  return {
    health: ({ signal } = {}) => request('/health', { signal }),
    embedText: (text, model, { signal } = {}) => request('/embed/text', {
      body: JSON.stringify({ text, model }), contentType: 'application/json', signal,
    }),
    embedAudio: (audio, model, { signal } = {}) => request(`/embed/audio?${new URLSearchParams({ model })}`, {
      body: audio, contentType: 'application/octet-stream', signal,
    }),
  }
}
