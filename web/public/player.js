import { createPlayerQueue } from './player-queue.js'
import { createPlayerSources } from './player-sources.js'
import { bindMainAudio } from './player-events.js'
import { el, post, tell, task } from './ui.js'
import { bindTransport, renderPlayer, renderQueue } from './player-view.js'
import { createListenTracker } from './listen-tracker.js'
import { DEFAULT_PLAYER_VOLUME } from './constants/player.js'

export function createPlayer(store, setup) {
  const main = new Audio()
  main.preload = 'metadata'

  const playlist = createPlayerQueue(store)
  const listens = createListenTracker(setup)
  let similar = []
  let remote

  main.volume = el('volume').value = store.get('volume', DEFAULT_PLAYER_VOLUME)
  const sources = createPlayerSources({ audio: main, render })
  const stream = id => '/api/stream?id=' + encodeURIComponent(id)

  function snapshot() {
    return {
      queue: playlist.tracks(),
      index: playlist.index(),
      ...sources.snapshot(playlist.current()),
    }
  }

  const shown = () => remote?.target() || snapshot()
  const dispatch = args =>
    remote?.target() ? remote.command(args) : command(args)

  function persist() {
    playlist.persist(main.currentTime)
  }

  let queueKey

  function drawQueue() {
    const state = shown()
    const key = JSON.stringify([
      remote?.selected(),
      state.index,
      state.queue.map(t => [t.id, t.title, t.artist, t.queueReason]),
    ])
    if (key === queueKey) return

    queueKey = key
    renderQueue(state, dispatch)
  }

  function render() {
    renderPlayer(shown(), Boolean(remote?.target() && !remote.available()))
  }

  async function select(i, play = true, offset = 0) {
    if (!playlist.tracks()[i]) return

    return sources.local(() => {
      const current = playlist.select(i)
      listens.reset()
      main.src = stream(current.id)
      main.currentTime = offset
      persist()
      drawQueue()
      render()

      if (play) return main.play()
    })
  }

  async function smart() {
    const current = playlist.current()
    if (!current) throw Error('Сначала выберите запись из библиотеки.')

    const queued = playlist.tracks()
    const list = await post('/queue', {
      referenceId: current.id,
      queued: queued.map(t => t.id),
      similar,
    })
    if (playlist.current() !== current || playlist.tracks() !== queued) return 0

    playlist.append(
      list.map(({ track, source, reason }) => ({
        ...track,
        queueReason: source === 'library' ? 'Из медиатеки' : reason,
      })),
    )
    persist()
    drawQueue()
    if (!list.length) tell('В этой библиотеке больше нет подходящих записей.')
    return list.length
  }

  async function next() {
    if (playlist.index() + 1 >= playlist.tracks().length && !(await smart()))
      return

    await select(playlist.index() + 1)
  }

  function changeVolume(v) {
    el('volume').value = v
    store.set('volume', v)
    return sources.setVolume(v)
  }

  bindMainAudio(main, {
    track: playlist.current,
    local: sources.isLocal,
    listens,
    next,
    render,
    store,
  })
  bindTransport(dispatch, shown)
  if (playlist.tracks()[playlist.index()])
    task(() => select(playlist.index(), false, store.get('position', 0)))()

  function moveTrack(track, before) {
    if (!playlist.move(track, before)) return

    persist()
    drawQueue()
  }

  async function removeTrack(track) {
    const i = playlist.remove(track)
    if (i < 0) return

    if (playlist.current()?.id === track.id) {
      if (playlist.tracks().length)
        return select(Math.min(i, playlist.tracks().length - 1), false)

      await sources.restore()
      main.removeAttribute('src')
      main.load()
      playlist.clear()
      listens.reset()
    }

    persist()
    drawQueue()
    render()
  }

  async function command(args) {
    switch (args.name) {
      case 'playTracks':
        playlist.replace(args.tracks)
        return select(args.index, args.playing !== false, args.position)
      case 'playTrack':
        return select(playlist.include(args.track))
      case 'play':
        return sources.play()
      case 'pause':
        return sources.pause()
      case 'smart':
        return smart()
      case 'next':
        return next()
      case 'previous':
        return select(Math.max(playlist.index() - 1, 0))
      case 'volume':
        return changeVolume(args.volume)
      case 'seek':
        return sources.seek(args.position)
      case 'preview':
        return sources.audition(args.track, args.fragment)
      case 'restore':
        return sources.restore()
      case 'removeTrack':
        return removeTrack(args.track)
      case 'moveTrack':
        return moveTrack(args.track, args.before)
      case 'clearQueue':
        await sources.restore()
        playlist.clear()
        listens.reset()
        main.removeAttribute('src')
        main.load()
        persist()
        drawQueue()
        render()
        return
      default:
        throw Error('Unsupported command')
    }
  }

  function playSpotify(track) {
    if (remote?.target())
      throw Error('Выберите этот браузер для воспроизведения Spotify.')

    return sources.spotify(track)
  }

  return {
    snapshot,
    command,
    similar: ids => {
      similar = ids
    },
    setRemote: value => {
      remote = value
    },
    refresh: () => {
      render()
      drawQueue()
    },
    audition: (track, fragment) =>
      dispatch({ name: 'preview', track, fragment }),
    play: track => dispatch({ name: 'playTrack', track }),
    spotify: playSpotify,
    pause: () => dispatch({ name: 'pause' }),
  }
}
