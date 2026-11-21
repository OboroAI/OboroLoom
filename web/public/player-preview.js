import { tell } from './ui.js'

export function createPreview({ returned, render }) {
  let current
  function stop() {
    if (!current) return
    const { audio } = current
    current = undefined
    returned()
    for (const event of [
      'onended',
      'onerror',
      'ontimeupdate',
      'onpause',
      'onplay',
    ])
      audio[event] = null
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    render()
  }

  async function play(track, fragment, volume) {
    const params = new URLSearchParams({ id: track.id })
    if (fragment) {
      params.set('start', fragment.startSeconds)
      params.set('end', fragment.endSeconds)
    }
    const audio = new Audio('/api/stream?' + params)
    current = { track, audio }
    audio.volume = volume
    audio.onended = () => {
      if (current?.audio === audio) stop()
    }
    audio.onerror = () => {
      if (current?.audio !== audio) return
      stop()
      tell('Не удалось прослушать запись.')
    }
    audio.ontimeupdate = audio.onpause = audio.onplay = render
    try {
      await audio.play()
    } catch (error) {
      if (current?.audio !== audio) return
      stop()
      throw error
    }
  }

  return { current: () => current, play, stop }
}
