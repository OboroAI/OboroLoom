// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import { SDK_URL } from './constants/client.js'
import { failure } from './errors.js'
const sdkLoads = new WeakMap()
export function spotifyTrackUri(track) {
  if (/^spotify:track:[a-zA-Z0-9]{22}$/.test(track?.spotifyUri || ''))
    return track.spotifyUri
  try {
    const url = new URL(track?.spotifyUrl)
    const match = url.pathname.match(
      /^\/(?:intl-[a-z]+\/)?track\/([a-zA-Z0-9]{22})\/?$/,
    )
    if (
      url.protocol === 'https:' &&
      url.hostname === 'open.spotify.com' &&
      match
    )
      return `spotify:track:${match[1]}`
  } catch {
    // Only an explicit Spotify track URL or URI is playable.
  }
  throw failure('invalid_track', 'У трека нет корректной ссылки Spotify.')
}

export function loadSpotifySdk(win = window, doc = document) {
  if (win.Spotify?.Player) return Promise.resolve(win.Spotify)
  if (sdkLoads.has(win)) return sdkLoads.get(win)
  const pending = new Promise((resolve, reject) => {
    const previous = win.onSpotifyWebPlaybackSDKReady
    let script = doc.querySelector(`script[src="${SDK_URL}"]`)
    const owned = !script
    if (!script) {
      script = doc.createElement('script')
      script.src = SDK_URL
      script.async = true
    }
    const cleanup = () => {
      clearTimeout(timer)
      script.removeEventListener('error', failed)
      if (win.onSpotifyWebPlaybackSDKReady === ready)
        win.onSpotifyWebPlaybackSDKReady = previous
    }
    const failed = () => {
      cleanup()
      if (owned) script.remove()
      reject(
        failure(
          'sdk_load_failed',
          'Не удалось загрузить плеер Spotify. Повторите попытку.',
        ),
      )
    }
    const ready = () => {
      cleanup()
      try {
        previous?.()
      } finally {
        if (win.Spotify?.Player) resolve(win.Spotify)
        else {
          if (owned) script.remove()
          reject(failure('sdk_load_failed', 'Плеер Spotify недоступен.'))
        }
      }
    }
    const timer = setTimeout(failed, 30000)
    win.onSpotifyWebPlaybackSDKReady = ready
    script.addEventListener('error', failed)
    if (owned) doc.head.appendChild(script)
  })
  sdkLoads.set(win, pending)
  pending.catch(() => sdkLoads.delete(win))
  return pending
}
