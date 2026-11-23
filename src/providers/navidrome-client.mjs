import { createHash, randomBytes } from 'node:crypto'
import { MAX_AUDIO_BYTES } from '../constants/audio.mjs'
import { apiUrl, createTransport } from './transport.mjs'

export function subsonicServerUrl(value) {
  const base = new URL(value)
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)
  if (
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    !(base.protocol === 'https:' || (loopback && base.protocol === 'http:'))
  ) {
    throw new Error(
      'Use an HTTPS server URL or HTTP on loopback, and separate account credentials',
    )
  }

  return base
}

export function createSubsonicClient(config, options) {
  const api = createTransport('Navidrome', options)
  function endpoint(name, params) {
    if (
      !config.enabled ||
      !config.url ||
      !config.username ||
      !config.password
    ) {
      throw new Error('Navidrome requires a server URL, username and password')
    }
    const base = subsonicServerUrl(config.url)
    const salt = randomBytes(12).toString('hex')
    const token = createHash('md5')
      .update(config.password + salt)
      .digest('hex')
    return apiUrl(base.href.replace(/\/?$/, '/'), `rest/${name}.view`, {
      u: config.username,
      t: token,
      s: salt,
      v: '1.16.1',
      c: 'oboro-loom',
      f: 'json',
      ...params,
    })
  }

  return {
    async call(name, params, signal) {
      const json = await api.json(endpoint(name, params), { signal })
      const response = json?.['subsonic-response']
      if (response?.status !== 'ok')
        throw new Error(
          `Navidrome ${name} failed (code ${Number(response?.error?.code) || 'unknown'})`,
        )
      return response
    },
    async stream(id, signal) {
      const bytes = await api.bytes(endpoint('stream', { id, format: 'raw' }), {
        signal,
        limit: MAX_AUDIO_BYTES,
      })
      if (!bytes.length || /^[<{]/.test(bytes.toString('ascii', 0, 1)))
        throw new Error('Navidrome stream unavailable')
      return bytes
    },
  }
}
