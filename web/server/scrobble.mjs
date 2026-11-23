import { createTransport } from '../../src/providers/transport.mjs'
import { openListenDatabase } from './listen-database.mjs'
import { fail } from './http.mjs'

import { lastfmParams, listenAccounts } from './listen-accounts.mjs'

async function deliver(provider, config, event, fetchImpl) {
  const { track, startedAt, nowPlaying } = event
  const ts = Math.floor(startedAt / 1000)
  const params = {
    artist: track.artist,
    track: track.title,
    ...(track.album && { album: track.album }),
  }

  const transport = createTransport(provider, { fetchImpl })
  if (provider === 'lastfm') {
    const data = await transport.json('https://ws.audioscrobbler.com/2.0/', {
      method: 'POST',
      limit: 65536,
      body: lastfmParams(config, {
        ...params,
        method: nowPlaying ? 'track.updateNowPlaying' : 'track.scrobble',
        ...(!nowPlaying && { timestamp: ts }),
      }),
    })
    if (data.error) throw Error('Last.fm rejected this listen')
    return
  }
  await transport.bytes('https://api.listenbrainz.org/1/submit-listens', {
    method: 'POST',
    limit: 16384,
    headers: {
      authorization: 'Token ' + config.token,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      listen_type: nowPlaying ? 'playing_now' : 'single',
      payload: [
        {
          ...(!nowPlaying && { listened_at: ts }),
          track_metadata: {
            artist_name: track.artist,
            track_name: track.title,
            release_name: track.album,
          },
        },
      ],
    }),
  })
}
export function createScrobbler({ directory, config = {}, fetchImpl = fetch }) {
  const accounts = listenAccounts(directory, config, fetchImpl)
  const db = openListenDatabase(
    directory,
    'scrobbles.sqlite',
    'CREATE TABLE IF NOT EXISTS listens(id TEXT, provider TEXT, event TEXT, sent INTEGER DEFAULT 0, PRIMARY KEY(id,provider))',
  )
  let busy
  function flush() {
    if (busy) return busy
    busy = (async () => {
      for (const [key, settings] of accounts.providers()) {
        for (const row of db
          .prepare(
            'SELECT id,event FROM listens WHERE provider=? AND sent=0 ORDER BY rowid LIMIT 30',
          )
          .all(key)) {
          try {
            await deliver(key, settings, JSON.parse(row.event), fetchImpl)
          } catch {
            break
          }
          db.prepare(
            "UPDATE listens SET sent=1,event='' WHERE provider=? AND id=?",
          ).run(key, row.id)
        }
      }
    })().finally(() => {
      busy = undefined
    })
    return busy
  }

  const timer = setInterval(() => void flush(), 60000)
  timer.unref()
  return {
    get enabled() {
      return accounts.providers().length > 0
    },
    accounts: accounts.status,
    async connect(provider, action, token) {
      await busy
      const result = await accounts.connect(provider, action, token)
      if (action === 'disconnect')
        db.prepare('DELETE FROM listens WHERE provider=? AND sent=0').run(
          provider,
        )
      return result
    },
    async submit({ id, track, startedAt, playedSeconds, nowPlaying = false }) {
      if (!accounts.providers().length) return { accepted: false }
      if (
        !/^[a-z0-9-]{36}$/i.test(id) ||
        !Number.isSafeInteger(startedAt) ||
        startedAt > Date.now() + 1000 ||
        !Number.isFinite(track.duration) ||
        track.duration <= 30
      )
        return { accepted: false }
      const event = {
        startedAt,
        track: { title: track.title, artist: track.artist, album: track.album },
        nowPlaying,
      }
      if (nowPlaying) {
        await Promise.allSettled(
          accounts
            .providers()
            .map(([key, c]) => deliver(key, c, event, fetchImpl)),
        )
        return { accepted: true }
      }
      const threshold = Math.min(track.duration / 2, 240)
      if (
        !Number.isFinite(playedSeconds) ||
        Math.min((Date.now() - startedAt) / 1000, playedSeconds) < threshold
      )
        throw fail(400, 'Listening threshold has not been reached')
      for (const [key] of accounts.providers())
        db.prepare(
          'INSERT OR IGNORE INTO listens(id,provider,event) VALUES (?,?,?)',
        ).run(id, key, JSON.stringify(event))
      await flush()
      return { accepted: true }
    },
    async close() {
      clearInterval(timer)
      await busy
      db.close()
      accounts.close()
    },
  }
}
