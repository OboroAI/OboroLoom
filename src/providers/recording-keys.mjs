import { LOCAL_TRACKS_STATUS } from '../constants/catalog.mjs'
import {
  RECORDING_DURATION_TOLERANCE_SECONDS,
  RECORDING_ISRC_PATTERN,
  RECORDING_MBID_PATTERN,
} from '../constants/recording-identity.mjs'
import { foldText } from '../text.mjs'

function scopedIds(track) {
  const local = LOCAL_TRACKS_STATUS.id
  const sources = Array.isArray(track.candidateSources)
    ? track.candidateSources
    : []
  const source = sources
    .find(value => typeof value === 'string')
    ?.split(':', 1)[0]
  const inferredProvider = source?.startsWith('listenbrainz-')
    ? 'listenbrainz'
    : source
  const provider =
    typeof track.provider === 'string' ? track.provider.trim() : undefined
  const scope = sources.includes(local)
    ? local
    : (provider || inferredProvider || local).toLowerCase()
  const ids = [track.id, ...(scope === local ? [] : [track.providerTrackId])]

  return ids
    .filter(id => typeof id === 'string' && id)
    .map(id => `id:${scope}:${id}`)
}

function normalizedCredit(value) {
  return typeof value === 'string'
    ? foldText(value)
        .replace(/['’]/gu, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()
    : ''
}

export function keysFor(track) {
  const mbid = [
    track.recordingMbid,
    track.mbzRecordingId,
    track.musicBrainzRecordingId,
  ]
    .filter(value => typeof value === 'string')
    .map(value => value.trim().toLowerCase())
    .find(value => RECORDING_MBID_PATTERN.test(value))
  const isrcs = [track.isrc, ...(Array.isArray(track.isrcs) ? track.isrcs : [])]
    .filter(value => typeof value === 'string')
    .map(value => value.toUpperCase().replace(/[-\s]/g, ''))
    .filter(value => RECORDING_ISRC_PATTERN.test(value))

  const title = normalizedCredit(track.title || track.name)
  const artist = normalizedCredit(track.artist?.name || track.artist)
  const name = title && artist ? `name:${artist}:${title}` : undefined
  const duration =
    Number.isFinite(track.duration) && track.duration > 0
      ? track.duration
      : undefined

  return { ids: scopedIds(track), mbid, isrcs: new Set(isrcs), name, duration }
}

export function recordingExclusionKeys(track) {
  const { ids, mbid, isrcs } = keysFor(track)
  return [
    ...ids,
    ...(mbid ? [`mbid:${mbid}`] : []),
    ...Array.from(isrcs, code => `isrc:${code}`),
  ]
}

export function compatibleIdentifiers(left, right) {
  if (left.mbid && right.mbid) return left.mbid === right.mbid
  if (left.isrcs.size && right.isrcs.size)
    return [...left.isrcs].some(code => right.isrcs.has(code))

  return true
}

export function compatibleDuration(left, right) {
  return (
    left === undefined ||
    right === undefined ||
    Math.abs(left - right) <= RECORDING_DURATION_TOLERANCE_SECONDS
  )
}
