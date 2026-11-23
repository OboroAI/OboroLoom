import { foldText } from '../text.mjs'
import { recordingExclusionKeys } from '../providers/recording-identity.mjs'

const normal = value =>
  typeof value === 'string' || typeof value === 'number'
    ? foldText(String(value)).trim()
    : ''
const unpack = value =>
  Array.isArray(value) ? value : value == null ? [] : [value]
function terms(...values) {
  return new Set(
    values
      .flatMap(unpack)
      .map(value => normal(value?.name ?? value?.value ?? value))
      .flatMap(value => value.split(/[,;|/]/))
      .map(s => s.trim())
      .filter(Boolean),
  )
}
const intersects = (a, b) => {
  for (const key of a) if (b.has(key)) return true
  return false
}

export function queueMetadata(track) {
  const artist = normal(track.artistId || track.artist?.name || track.artist)
  const album = track.albumId
    ? 'id:' + track.albumId
    : track.album
      ? normal(track.albumArtist || track.artist) + '/' + normal(track.album)
      : ''
  const playlists = [...unpack(track.playlists), ...unpack(track.playlistIds)]
    .map(value => value?.id ?? value?.name ?? value)
    .filter(
      value =>
        (typeof value === 'string' && value.length) ||
        typeof value === 'number',
    )
    .map(String)
  return {
    artist,
    album,
    playlists: new Set(playlists),
    genre: terms(track.genres, track.genre),
    mood: terms(track.tags?.mood, track.mood),
    bpm: Number(track.bpm),
    year: Number(track.year),
    starred: track.starred,
    stars: Number(track.rating) || 0,
  }
}

export function queueKeys(track, ambiguous) {
  if (typeof track === 'string' || typeof track === 'number')
    return [String(track)]
  if (!track) return []
  const id = track.mediaFileId || track.id
  return [
    id && String(id),
    track.id && String(track.id),
    ...recordingExclusionKeys(track),
  ].filter(key => key && !ambiguous.has(key))
}

export function ambiguousCodes(tracks) {
  const mbids = new Map(),
    ambiguous = new Set()
  for (const track of tracks.filter(Boolean)) {
    const keys = recordingExclusionKeys(track)
    const mbid = keys.find(key => key.startsWith('mbid:'))
    if (!mbid) continue
    for (const key of keys.filter(key => key.startsWith('isrc:'))) {
      if (mbids.has(key) && mbids.get(key) !== mbid) ambiguous.add(key)
      else mbids.set(key, mbid)
    }
  }

  return ambiguous
}

export function queueScore(candidate, seed, rank, liked, sharedPlaylist) {
  const reasons = []
  if (rank !== undefined) reasons.push([30 / (1 + rank / 30), 'provider'])
  if (seed.artist && candidate.artist === seed.artist)
    reasons.push([12, 'artist'])
  if (sharedPlaylist || intersects(candidate.playlists, seed.playlists))
    reasons.push([14, 'playlist'])
  if (intersects(candidate.genre, seed.genre)) reasons.push([10, 'genre'])
  if (intersects(candidate.mood, seed.mood)) reasons.push([8, 'mood'])
  if (liked) reasons.push([3, 'liked'])
  if (!reasons.length) return { score: 0, reason: 'library' }
  let score = reasons.reduce((sum, [weight]) => sum + weight, 0)
  if (candidate.bpm > 0 && seed.bpm > 0)
    score += Math.max(0, 5 - Math.abs(candidate.bpm - seed.bpm) / 5)
  if (candidate.year > 0 && seed.year > 0)
    score += Math.max(0, 3 - Math.abs(candidate.year - seed.year) / 5)
  score +=
    Math.max(0, Math.min(2, candidate.stars / 2)) + (candidate.starred ? 3 : 0)
  return { score, reason: reasons[0][1] }
}
