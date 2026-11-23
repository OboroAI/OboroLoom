import {
  ambiguousCodes,
  queueKeys,
  queueMetadata,
  queueScore,
} from './history/queue-metadata.mjs'

function eligible(item, selection) {
  const used = selection.artists.get(item.artist) ?? 0
  return (
    (!item.artist || used < 2) &&
    (!item.album || !selection.albums.has(item.album))
  )
}

function queueReader(sorted, selection) {
  let index = 0
  let front = 0
  const deferred = []
  function firstDeferred() {
    while (front < deferred.length && !eligible(deferred[front], selection))
      front++
    return deferred[front]
  }

  return () => {
    const waiting = firstDeferred()
    if (waiting && waiting.artist !== selection.previous)
      return deferred[front++]
    while (index < sorted.length) {
      const item = sorted[index++]
      if (!eligible(item, selection)) continue
      if (!item.artist || item.artist !== selection.previous) return item
      deferred.push(item)
    }
    if (front < deferred.length) return deferred[front++]
  }
}

function takeDiverse(sorted, selection, limit) {
  const next = queueReader(sorted, selection)
  while (selection.result.length < limit) {
    const item = next()
    if (!item) break
    selection.previous = item.artist
    if (item.artist)
      selection.artists.set(
        item.artist,
        (selection.artists.get(item.artist) ?? 0) + 1,
      )
    if (item.album) selection.albums.add(item.album)
    selection.result.push({
      track: item.track,
      source: item.score ? 'similar' : 'library',
      reason: item.reason,
    })
  }
}

function rankMap(similar, keys) {
  const ranks = new Map()
  for (const [i, item] of similar.entries()) {
    for (const key of keys(item?.track ?? item))
      if (!ranks.has(key)) ranks.set(key, i)
  }

  return ranks
}

function playable(track) {
  return (
    track?.id &&
    !track.missing &&
    !track.isRadio &&
    (track.canPreview ?? track.hasAudio !== false)
  )
}

function collectPool(
  { tracks, reference, queued, excluded, history, similar, playlistSongIds },
  seed,
) {
  const ambiguous = ambiguousCodes(tracks)
  const keys = track => queueKeys(track, ambiguous)
  const skip = new Set([
    ...keys(reference),
    ...queued.flatMap(entry => keys(entry?.track ?? entry)),
    ...[...excluded].filter(key => !ambiguous.has(key)),
  ])
  const liked = new Set(
    history
      .filter(item => item.rating === 'like')
      .flatMap(item => keys(item.track ?? item)),
  )
  const playlist = new Set([...playlistSongIds].map(String))
  const ranks = rankMap(similar, keys)
  const pool = []
  for (const track of tracks.filter(playable)) {
    const aliases = keys(track)
    if (aliases.some(key => skip.has(key))) continue
    for (const key of aliases) skip.add(key)
    const meta = queueMetadata(track)
    const rank = Math.min(
      ...aliases.filter(key => ranks.has(key)).map(key => ranks.get(key)),
    )
    const signal = queueScore(
      meta,
      seed,
      Number.isFinite(rank) ? rank : undefined,
      aliases.some(key => liked.has(key)),
      aliases.some(key => playlist.has(key)),
    )
    pool.push({
      track,
      artist: meta.artist,
      album: meta.album,
      ...signal,
      tie: signal.score ? 0 : Math.random(),
    })
  }

  return pool
}

export function smartQueue({
  tracks,
  reference = {},
  queued = [],
  excluded = [],
  history = [],
  similar = [],
  limit = 10,
  playlistSongIds = [],
}) {
  const seed = queueMetadata(reference)
  const pool = collectPool(
    { tracks, reference, queued, excluded, history, similar, playlistSongIds },
    seed,
  )
  const selection = {
    result: [],
    artists: new Map(),
    albums: new Set(),
    previous: seed.artist,
  }

  const otherAlbums = pool.filter(
    item => !seed.album || item.album !== seed.album,
  )
  const confirmed = otherAlbums
    .filter(item => item.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        String(a.track.id).localeCompare(String(b.track.id)),
    )
  takeDiverse(confirmed, selection, limit)
  const fallback = otherAlbums
    .filter(item => !item.score)
    .sort((a, b) => a.tie - b.tie)
  takeDiverse(fallback, selection, limit)
  if (!selection.result.length && seed.album) {
    const same = pool
      .filter(item => item.album === seed.album)
      .map(item => ({
        ...item,
        score: 0,
        reason: 'library',
        tie: Math.random(),
      }))
      .sort((a, b) => a.tie - b.tie)
    takeDiverse(same, selection, Math.min(1, limit))
  }

  return selection.result
}
