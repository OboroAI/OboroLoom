import { setTimeout as delay } from 'node:timers/promises'
import {
  EMBEDDING_TIMEOUT_MS,
  HEALTH_TIMEOUT_MS,
  WORKER_BUSY_DELAY_MS,
  WORKER_BUSY_RETRIES,
  WORKER_MAX_RESPONSE_BYTES,
  WORKER_PORT,
} from './constants/worker.mjs'
import { readResponseText } from './response-body.mjs'

async function readJson(response) {
  if (!response.body) throw new Error('Empty worker response')

  const text = await readResponseText(
    response.body,
    WORKER_MAX_RESPONSE_BYTES,
    () => new Error('Worker response exceeds the size limit'),
  )

  const result = JSON.parse(text)
  if (!response.ok || result.error) {
    throw Object.assign(
      new Error(result.error?.message || `Worker HTTP ${response.status}`),
      { status: response.status },
    )
  }

  return result
}

export function createWorkerClient({
  origin = `http://localhost:${process.env.OBORO_WORKER_PORT || WORKER_PORT}`,
  token = process.env.OBORO_WORKER_TOKEN,
  fetchImpl = fetch,
} = {}) {
  const base = new URL(origin)
  if (
    base.protocol !== 'http:' ||
    base.hostname !== 'localhost' ||
    base.username ||
    base.password ||
    base.pathname !== '/' ||
    base.search ||
    base.hash
  )
    throw new TypeError('Worker origin must be an HTTP localhost origin')

  if (typeof token !== 'string' || !/^[!-~]{24,}$/.test(token))
    throw new TypeError(
      'OBORO_WORKER_TOKEN must contain at least 24 non-whitespace ASCII characters',
    )

  async function request(endpoint, { body, contentType, signal } = {}) {
    const method = body === undefined ? 'GET' : 'POST'
    const timeoutMs =
      method === 'GET' ? HEALTH_TIMEOUT_MS : EMBEDDING_TIMEOUT_MS

    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted()
      const timeout = AbortSignal.timeout(timeoutMs)
      const response = await fetchImpl(new URL(endpoint, base), {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(contentType && { 'Content-Type': contentType }),
        },
        redirect: 'error',
        body,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })

      if (response.status === 429 && attempt < WORKER_BUSY_RETRIES) {
        await response.body?.cancel().catch(() => {})
        await delay(WORKER_BUSY_DELAY_MS, undefined, { signal })
        continue
      }

      return readJson(response)
    }
  }

  return {
    health: ({ signal } = {}) => request('/health', { signal }),
    embedText: (text, model, { signal } = {}) =>
      request('/embed/text', {
        body: JSON.stringify({ text, model }),
        contentType: 'application/json',
        signal,
      }),
    embedAudio: (audio, model, { signal } = {}) =>
      request(`/embed/audio?${new URLSearchParams({ model })}`, {
        body: audio,
        contentType: 'application/octet-stream',
        signal,
      }),
  }
}
