import {
  LISTENBRAINZ_MAX_RESPONSE_BYTES,
  LISTENBRAINZ_ORIGIN,
} from '../../constants/catalog.mjs'
import { readResponseText } from '../../response-body.mjs'

export function problem(message) {
  return Object.assign(new Error(message), { source: 'ListenBrainz' })
}

export function warning(error, fallback) {
  return error?.source === 'ListenBrainz' ? error.message : fallback
}

export function createRequest({ fetchImpl, timeoutMs, userAgent }) {
  return async function request(
    path,
    params,
    signal,
    origin = LISTENBRAINZ_ORIGIN,
  ) {
    signal?.throwIfAborted()

    const url = new URL(path, origin)
    for (const [name, value] of Object.entries(params))
      url.searchParams.set(name, String(value))

    let response
    try {
      const timeout = AbortSignal.timeout(timeoutMs)
      response = await fetchImpl(url, {
        redirect: 'manual',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { Accept: 'application/json', 'User-Agent': userAgent },
      })
    } catch {
      signal?.throwIfAborted()
      throw problem(
        'ListenBrainz: запрос не выполнен вовремя или сеть недоступна.',
      )
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      throw problem(`ListenBrainz недоступен (HTTP ${response.status}).`)
    }
    if (!response.body) throw problem('ListenBrainz вернул пустой ответ.')

    const tooLarge = () =>
      problem('ListenBrainz: ответ превышает допустимый размер.')
    if (
      Number(response.headers.get('content-length')) >
      LISTENBRAINZ_MAX_RESPONSE_BYTES
    ) {
      await response.body.cancel().catch(() => {})
      throw tooLarge()
    }

    const text = await readResponseText(
      response.body,
      LISTENBRAINZ_MAX_RESPONSE_BYTES,
      tooLarge,
    )
    try {
      return JSON.parse(text)
    } catch {
      throw problem('ListenBrainz вернул некорректный JSON.')
    }
  }
}
