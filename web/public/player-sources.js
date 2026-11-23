import { createPreview } from './player-preview.js'
import { spotifyConnection } from './player-events.js'
import { createSpotifyClient } from './spotify/client.js'
import { api, tell } from './ui.js'

export function createPlayerSources({ audio: main, render }) {
  let source = 'local'
  let spotifyState = {}
  let spotifyActive = false
  let generation = 0

  const preview = createPreview({
    returned: () => {
      source = 'local'
    },
    render,
  })
  const volume = main.volume
  const request = (path, options) => api('/discovery' + path, options)
  const spotify = createSpotifyClient({
    request,
    name: 'Oboro Loom',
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

  function snapshot(current) {
    const isSpotify = source === 'spotify'
    const active = isSpotify
      ? spotifyState.track
      : source === 'preview'
        ? preview.current()?.track
        : current
    return {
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

  async function stopSpotify() {
    if (!spotifyActive && source !== 'spotify') return
    spotifyActive = false
    source = 'local'
    await spotify.stop()
  }

  async function local(action) {
    const ticket = ++generation
    preview.stop()
    if (spotifyActive || source === 'spotify') await stopSpotify()
    if (ticket !== generation) return

    main.pause()

    return action()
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

  function playSpotify(track) {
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

  void spotifyConnection(spotify).catch(() => {})

  return {
    snapshot,
    local,
    audition,
    spotify: playSpotify,
    isLocal: () => source === 'local',
    restore: () => local(render),
    play: () => (source === 'spotify' ? spotify.resume() : target().play()),
    pause: () => (source === 'spotify' ? spotify.pause() : target().pause()),
    seek(position) {
      if (source === 'spotify') return spotify.seek(position)

      target().currentTime = position
      render()
    },
    setVolume(volume) {
      main.volume = volume
      const active = preview.current()
      if (active) active.audio.volume = volume
      if (source === 'spotify') return spotify.setVolume(volume)
    },
  }
}
