import { button, el, label, task, time } from './ui.js'

export function bindTransport(command, snapshot) {
  const toggle = () => command({ name: snapshot().playing ? 'pause' : 'play' })
  el('toggle').onclick = task(toggle)
  for (const [id, name] of [
    ['next', 'next'],
    ['smart', 'smart'],
    ['stop-preview', 'restore'],
  ]) {
    el(id).onclick = task(() => command({ name }))
  }
  el('volume').onchange = task(event =>
    command({ name: 'volume', volume: Number(event.target.value) }),
  )
  el('position').onchange = task(event =>
    command({ name: 'seek', position: Number(event.target.value) }),
  )
  for (const [event, fn] of Object.entries({
    play: () => command({ name: 'play' }),
    pause: () => command({ name: 'pause' }),
    nexttrack: () => command({ name: 'next' }),
    previoustrack: () => command({ name: 'previous' }),
    seekto: e => command({ name: 'seek', position: e.seekTime }),
  })) {
    try {
      navigator.mediaSession?.setActionHandler(event, task(fn))
    } catch {}
  }
  document.addEventListener('keydown', event => {
    if (
      event.code === 'Space' &&
      !event.repeat &&
      !event.target.closest('input,select,button,a,textarea,summary') &&
      !el('toggle').disabled
    ) {
      event.preventDefault()
      task(toggle)()
    }
  })
}

function updateMediaSession(current, playing, unavailable) {
  if (navigator.mediaSession) {
    navigator.mediaSession.playbackState =
      unavailable || !current ? 'none' : playing ? 'playing' : 'paused'
    if (
      current &&
      (navigator.mediaSession.metadata?.title !== current.title ||
        navigator.mediaSession.metadata?.artist !== current.artist)
    ) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: current.title,
        artist: current.artist,
        album: current.album || '',
      })
    }
  }
}

export function renderPlayer(state, unavailable = false) {
  const { current, playing, queue, position, duration, source, volume } = state
  el('playing').textContent = current?.title || 'Плеер'
  el('artist').textContent = unavailable
    ? 'Устройство вне сети'
    : current?.artist || 'Выберите запись'
  el('toggle').textContent = playing ? 'Пауза' : 'Играть'
  el('toggle').disabled = unavailable || !current
  el('next').disabled = unavailable || !queue.length
  el('smart').disabled = unavailable || !queue.length
  el('stop-preview').hidden = source === 'local'
  el('position').max = Number.isFinite(duration) ? duration : 0
  el('position').value = position || 0
  el('position').disabled = unavailable || !current
  el('clock').value = time(position)
  el('volume').disabled = unavailable
  el('volume').value = volume
  updateMediaSession(current, playing, unavailable)
}

export function renderQueue(state, command) {
  el('queue').replaceChildren(
    ...state.queue.map((track, i) => {
      const row = label('', 'li')
      row.append(
        button(
          (i === state.index ? '▶ ' : '') + track.artist + ' · ' + track.title,
          () => command({ name: 'playTrack', track }),
        ),
      )
      if (track.queueReason) row.append(label(' ' + track.queueReason))
      if (i > 0)
        row.append(
          button('Выше', () =>
            command({ name: 'moveTrack', track, before: state.queue[i - 1] }),
          ),
        )
      row.append(
        button('Убрать', () => command({ name: 'removeTrack', track })),
      )
      return row
    }),
  )
}
