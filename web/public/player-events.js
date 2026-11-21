import { el, task, tell } from './ui.js'

export function bindMainAudio(
  audio,
  { track, local, listens, next, render, store },
) {
  let lastSave = 0
  const tick = () => listens.tick(track(), !audio.paused && local())
  audio.ontimeupdate = () => {
    tick()
    if (Date.now() - lastSave > 2000) {
      store.set('position', audio.currentTime)
      lastSave = Date.now()
    }
    if (local()) render()
  }
  audio.onplaying = () => {
    if (local()) listens.playing(track())
    render()
  }
  audio.onpause = () => {
    tick()
    render()
  }
  audio.onended = task(next)
  audio.onloadedmetadata = render
  audio.onerror = () => tell('Аудиофайл недоступен.')
}

export async function spotifyConnection(spotify) {
  const state = await spotify.status()
  const control = el('spotify')
  control.hidden = !state.configured
  control.textContent = state.connected
    ? 'Отключить Spotify'
    : 'Подключить Spotify'
  control.onclick = () => {
    const action = state.connected ? spotify.disconnect() : spotify.login()
    action
      .catch(error => tell(error.message))
      .finally(() => spotifyConnection(spotify).catch(() => {}))
  }
}
