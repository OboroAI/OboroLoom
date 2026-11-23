export function createPlayerQueue(store) {
  let tracks = store.get('queue', [])
  let index = store.get('index', 0)
  let current

  function followCurrent() {
    index = Math.max(
      0,
      tracks.findIndex(track => track.id === current?.id),
    )
  }

  return {
    tracks: () => tracks,
    index: () => index,
    current: () => current,
    select(next) {
      if (!tracks[next]) return

      index = next
      current = tracks[index]

      return current
    },
    replace(next) {
      tracks = next
    },
    include(track) {
      const found = tracks.findIndex(row => row.id === track.id)
      if (found >= 0) return found

      tracks.push(track)

      return tracks.length - 1
    },
    append(entries) {
      tracks.push(...entries)
    },
    move(track, before) {
      const found = tracks.findIndex(row => row.id === track.id)
      if (found < 0 || track.id === before?.id) return false

      const [item] = tracks.splice(found, 1)
      const target = tracks.findIndex(row => row.id === before?.id)
      tracks.splice(target < 0 ? tracks.length : target, 0, item)
      followCurrent()

      return true
    },
    remove(track) {
      const found = tracks.findIndex(row => row.id === track.id)
      if (found < 0) return found

      tracks.splice(found, 1)
      followCurrent()

      // The audio owner selects a replacement or clears playback after stopping it.
      return found
    },
    clear() {
      tracks = []
      index = 0
      current = undefined
    },
    persist(position) {
      store.set('queue', tracks)
      store.set('index', index)
      store.set('position', position)
    },
  }
}
