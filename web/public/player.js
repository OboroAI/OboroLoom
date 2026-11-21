import { createPreview } from './player-preview.js'
import { bindMainAudio, spotifyConnection } from './player-events.js'
import { el, api, post, tell, task } from './ui.js'
import { bindTransport, renderPlayer, renderQueue } from './player-view.js'
import { createListenTracker } from './listen-tracker.js'
import { createSpotifyClient } from './spotify/client.js'

export function createPlayer(store, setup) {
  const main = new Audio()
  main.preload = 'metadata'
  let queue = store.get('queue', []),
    index = store.get('index', 0),
    current,
    source = 'local',
    spotifyState = {},
    generation = 0
  const listens = createListenTracker(setup)
  const preview = createPreview({
    returned: () => {
      source = 'local'
    },
    render,
  })
  let similar = [],
    remote,
    spotifyActive = false
  const volume = store.get('volume', 0.8)
  main.volume = el('volume').value = volume
  const request = (path, options) => api('/discovery' + path, options)
  const spotify = createSpotifyClient({
    request,
    name: 'Oboro Music',
    volume,
    onState: value => {
      spotifyState = value
      if (source === 'spotify') render()
    },
    onBeforePlay: () => {
      if (!spotifyActive) return
      preview.stop()
      source = 'spotify'
      main.pause()
      render()
    },
    onEnd: () => {
      spotifyActive = false
      if (source === 'spotify') {
        source = 'local'
        main.pause()
        render()
      }
    },
    onError: error => {
      spotifyActive = false
      if (source === 'spotify') {
        source = 'local'
        render()
      }
      tell(error.message)
      void spotifyConnection(spotify).catch(() => {})
    },
  })
  const target = () => (source === 'preview' ? preview.current().audio : main)
  const stream = id => '/api/stream?id=' + encodeURIComponent(id)
  function snapshot() {
    const isSpotify = source === 'spotify'
    const active = isSpotify
      ? spotifyState.track
      : source === 'preview'
        ? preview.current()?.track
        : current
    return {
      queue,
      index,
      current: active,
      source,
      position: isSpotify ? spotifyState.elapsed : target().currentTime,
      playing: isSpotify ? !spotifyState.paused : !target().paused,
      volume: main.volume,
      duration: isSpotify
        ? spotifyState.duration
        : Number.isFinite(target().duration)
          ? target().duration
          : active?.duration,
    }
  }
  const shown = () => remote?.target() || snapshot()
  const dispatch = args =>
    remote?.target() ? remote.command(args) : command(args)
  function persist() {
    store.set('queue', queue)
    store.set('index', index)
    store.set('position', main.currentTime)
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
  async function stopSpotify() {
    if (!spotifyActive && source !== 'spotify') return
    spotifyActive = false
    source = 'local'
    await spotify.stop()
  }
  async function restore() {
    const ticket = ++generation
    preview.stop()
    if (spotifyActive || source === 'spotify') await stopSpotify()
    if (ticket !== generation) return
    main.pause()
    render()
  }
  async function audition(track, fragment) {
    const ticket = ++generation
    preview.stop()
    main.pause()
    if (spotifyActive || source === 'spotify') await stopSpotify()
    if (ticket !== generation) return
    source = 'preview'
    await preview.play(track, fragment, main.volume)
  }
  async function select(i, play = true, offset = 0) {
    if (!queue[i]) return
    const ticket = ++generation
    preview.stop()
    if (spotifyActive || source === 'spotify') await stopSpotify()
    if (ticket !== generation) return
    main.pause()
    index = i
    current = queue[i]
    listens.reset()
    main.src = stream(current.id)
    main.currentTime = offset
    persist()
    drawQueue()
    render()
    if (play) await main.play()
  }
  async function smart() {
    if (!current) throw Error('Сначала выберите запись из библиотеки.')
    const list = await post('/queue', {
      referenceId: current.id,
      queued: queue.map(t => t.id),
      similar,
    })
    queue.push(
      ...list.map(({ track, source, reason }) => ({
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
    if (index + 1 >= queue.length && !(await smart())) return
    await select(index + 1)
  }
  function seek(s) {
    if (source === 'spotify') return spotify.seek(s)
    target().currentTime = s
    render()
  }
  function changeVolume(v) {
    main.volume = v
    const active = preview.current()
    if (active) active.audio.volume = v
    el('volume').value = v
    store.set('volume', v)
    if (source === 'spotify') return spotify.setVolume(v)
  }
  bindMainAudio(main, {
    track: () => current,
    local: () => source === 'local',
    listens,
    next,
    render,
    store,
  })
  bindTransport(dispatch, shown)
  if (queue[index]) task(() => select(index, false, store.get('position', 0)))()
  void spotifyConnection(spotify).catch(() => {})
  function moveTrack(track, before) {
    const found = queue.findIndex(row => row.id === track.id)
    if (found < 0 || track.id === before?.id) return
    const [item] = queue.splice(found, 1)
    const target = queue.findIndex(row => row.id === before?.id)
    queue.splice(target < 0 ? queue.length : target, 0, item)
    index = Math.max(
      0,
      queue.findIndex(row => row.id === current?.id),
    )
    persist()
    drawQueue()
  }
  async function removeTrack(track) {
    const i = queue.findIndex(row => row.id === track.id)
    if (i < 0) return
    queue.splice(i, 1)
    if (current?.id === track.id) {
      if (queue.length) return select(Math.min(i, queue.length - 1), false)
      await restore()
      main.removeAttribute('src')
      main.load()
      current = undefined
      listens.reset()
    }
    index = Math.max(
      0,
      queue.findIndex(row => row.id === current?.id),
    )
    persist()
    drawQueue()
    render()
  }
  async function command(args) {
    switch (args.name) {
      case 'playTracks':
        queue = args.tracks
        return select(args.index, args.playing !== false, args.position)
      case 'playTrack': {
        let i = queue.findIndex(t => t.id === args.track.id)
        if (i < 0) {
          queue.push(args.track)
          i = queue.length - 1
        }
        return select(i)
      }
      case 'play':
        return source === 'spotify' ? spotify.resume() : target().play()
      case 'pause':
        return source === 'spotify' ? spotify.pause() : target().pause()
      case 'smart':
        return smart()
      case 'next':
        return next()
      case 'previous':
        return select(Math.max(index - 1, 0))
      case 'volume':
        return changeVolume(args.volume)
      case 'seek':
        return seek(args.position)
      case 'preview':
        return audition(args.track, args.fragment)
      case 'restore':
        return restore()
      case 'removeTrack':
        return removeTrack(args.track)
      case 'moveTrack':
        return moveTrack(args.track, args.before)
      case 'clearQueue':
        await restore()
        queue = []
        index = 0
        current = undefined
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
    const ticket = ++generation
    spotifyActive = true
    return spotify.play(track).then(result => {
      if (ticket === generation && result?.requiresGesture) {
        spotifyActive = false
        tell('Устройство Spotify готово. Нажмите «Играть в Spotify» ещё раз.')
      }
      return result
    })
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
