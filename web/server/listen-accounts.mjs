import { createHash } from 'node:crypto'
import { openListenDatabase } from './listen-database.mjs'
import { createTransport } from '../../src/providers/transport.mjs'
import { fail } from './http.mjs'

export function lastfmParams(config, params) {
  const data = {
    api_key: config.apiKey,
    ...(config.sessionKey && { sk: config.sessionKey }),
    ...params,
  }

  const signature =
    Object.keys(data)
      .sort()
      .map(key => key + data[key])
      .join('') + config.sharedSecret
  return new URLSearchParams({
    ...data,
    api_sig: createHash('md5').update(signature).digest('hex'),
    format: 'json',
  })
}
export function listenAccounts(directory, config = {}, fetchImpl = fetch) {
  const db = openListenDatabase(
    directory,
    'listen-accounts-v1.sqlite',
    'CREATE TABLE IF NOT EXISTS accounts(provider TEXT PRIMARY KEY, credential TEXT, name TEXT)',
  )
  const http = createTransport('Scrobbling', { fetchImpl })
  let pending
  function effective(provider) {
    const base = config[provider] || {}
    const row = db
      .prepare('SELECT * FROM accounts WHERE provider=?')
      .get(provider)
    if (!row) return base
    return {
      ...base,
      enabled: !!row.credential,
      [provider === 'lastfm' ? 'sessionKey' : 'token']: row.credential,
    }
  }

  function providers() {
    return ['listenbrainz', 'lastfm']
      .map(p => [p, effective(p)])
      .filter(
        ([p, c]) =>
          c.enabled &&
          (p === 'lastfm'
            ? c.apiKey && c.sharedSecret && c.sessionKey
            : c.token),
      )
  }

  function save(provider, token, name) {
    db.prepare('INSERT OR REPLACE INTO accounts VALUES (?,?,?)').run(
      provider,
      token,
      name,
    )
  }

  function status() {
    const connected = new Set(providers().map(([p]) => p))
    return {
      listenbrainz: { connected: connected.has('listenbrainz') },
      lastfm: {
        configured: Boolean(
          config.lastfm?.apiKey && config.lastfm?.sharedSecret,
        ),
        connected: connected.has('lastfm'),
      },
    }
  }

  async function lastfm(method, params = {}) {
    const base = config.lastfm
    if (!base?.apiKey || !base.sharedSecret)
      throw fail(
        400,
        'Сначала задайте Last.fm API key и shared secret на сервере.',
      )
    const data = await http.json('https://ws.audioscrobbler.com/2.0/', {
      method: 'POST',
      limit: 16384,
      body: lastfmParams(
        { ...base, sessionKey: undefined },
        { method, ...params },
      ),
    })
    if (data.error)
      throw fail(
        400,
        'Last.fm не подтвердил вход. Откройте ссылку и повторите подтверждение.',
      )
    return data
  }

  async function connectListenBrainz(value) {
    if (typeof value !== 'string' || !value.trim() || value.length > 256)
      throw fail(400, 'Укажите пользовательский токен ListenBrainz.')
    const token = value.trim()
    const result = await http.json(
      'https://api.listenbrainz.org/1/validate-token',
      { headers: { Authorization: 'Token ' + token }, limit: 16384 },
    )
    if (result.valid !== true) throw fail(400, 'ListenBrainz отклонил токен.')
    save('listenbrainz', token, result.user_name || '')
    return status()
  }

  async function startLastFm() {
    const { token } = await lastfm('auth.getToken')
    if (!token) throw fail(502, 'Last.fm did not issue a token')
    pending = { token, expires: Date.now() + 3600000 }
    const params = new URLSearchParams({ api_key: config.lastfm.apiKey, token })
    return { authorizeUrl: 'https://www.last.fm/api/auth/?' + params }
  }

  async function finishLastFm() {
    const { token } = pending
    const { session } = await lastfm('auth.getSession', { token })
    if (pending?.token !== token || !session?.key)
      throw fail(400, 'Повторите вход в Last.fm.')
    pending = undefined
    save('lastfm', session.key, session.name || '')
    return status()
  }

  return {
    providers,
    status,
    async connect(provider, action, value) {
      if (!['lastfm', 'listenbrainz'].includes(provider))
        throw fail(400, 'Unknown scrobbling provider')
      if (action === 'disconnect') {
        pending = undefined
        save(provider, '', '')
        return status()
      }
      if (provider === 'listenbrainz' && action === 'connect')
        return connectListenBrainz(value)
      if (provider === 'lastfm' && action === 'start') return startLastFm()
      if (
        provider === 'lastfm' &&
        action === 'finish' &&
        pending?.expires > Date.now()
      )
        return finishLastFm()
      throw fail(400, 'Повторите подключение.')
    },
    close: () => db.close(),
  }
}
