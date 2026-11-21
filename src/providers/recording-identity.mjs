import { LOCAL_TRACKS_STATUS } from '../constants/catalog.mjs'
import {
  RECORDING_DURATION_TOLERANCE_SECONDS, RECORDING_ISRC_PATTERN, RECORDING_MBID_PATTERN,
} from '../constants/recording-identity.mjs'
import { foldText } from '../text.mjs'

function scopedIds(track) {
  const local = LOCAL_TRACKS_STATUS.id
  const sources = Array.isArray(track.candidateSources) ? track.candidateSources : []
  const source = sources.find(value => typeof value === 'string')?.split(':', 1)[0]
  const inferredProvider = source?.startsWith('listenbrainz-') ? 'listenbrainz' : source
  const provider = typeof track.provider === 'string' ? track.provider.trim() : undefined
  const scope = sources.includes(local) ? local : (provider || inferredProvider || local).toLowerCase()
  const ids = [track.id, ...(scope === local ? [] : [track.providerTrackId])]

  return ids.filter(id => typeof id === 'string' && id).map(id => `id:${scope}:${id}`)
}

function normalizedCredit(value) {
  return typeof value === 'string'
    ? foldText(value).replace(/['’]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    : ''
}

function keysFor(track) {
  const mbid = [track.recordingMbid, track.mbzRecordingId, track.musicBrainzRecordingId]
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
  const duration = Number.isFinite(track.duration) && track.duration > 0 ? track.duration : undefined

  return { ids: scopedIds(track), mbid, isrcs, name, duration }
}

function compatibleIdentifiers(track, entry) {
  if (track.mbid && entry.mbid) return track.mbid === entry.mbid
  if (track.isrcs.length && entry.isrcs.size) return track.isrcs.some(code => entry.isrcs.has(code))

  return true
}

function compatibleDuration(track, entry) {
  const duration = entry.durations.get(track.name)

  return duration === undefined || track.duration === undefined ||
    Math.abs(duration - track.duration) <= RECORDING_DURATION_TOLERANCE_SECONDS
}

export function createRecordingIndex() {
  const entries = new Map()
  const aliases = new Map()

  function matches(keys, eligible) {
    const found = new Set()
    for (const key of keys) {
      for (const entry of aliases.get(key) ?? []) {
        if (eligible(entry)) found.add(entry)
      }
    }

    return found
  }

  function uniqueValue(entries) {
    if (entries.size !== 1) return undefined

    const [entry] = entries

    return entry.value
  }

  return {
    find(track) {
      const details = keysFor(track)
      const compatible = entry => compatibleIdentifiers(details, entry)

      const direct = matches(details.ids, compatible)
      if (direct.size) return uniqueValue(direct)

      const recording = matches(details.mbid ? [`mbid:${details.mbid}`] : [], compatible)
      if (recording.size) return uniqueValue(recording)

      const isrc = matches(details.isrcs.map(code => `isrc:${code}`), compatible)
      if (isrc.size) return uniqueValue(isrc)

      const metadata = matches(details.name ? [details.name] : [], entry =>
        compatible(entry) && compatibleDuration(details, entry))

      return uniqueValue(metadata)
    },

    add(track, value = track) {
      const details = keysFor(track)
      let entry = entries.get(value)
      if (!entry) {
        entry = { value, mbid: undefined, isrcs: new Set(), durations: new Map() }
        entries.set(value, entry)
      }

      entry.mbid ??= details.mbid
      for (const code of details.isrcs) entry.isrcs.add(code)
      if (details.name && !entry.durations.has(details.name) && details.duration !== undefined) {
        entry.durations.set(details.name, details.duration)
      }

      const keys = [
        ...details.ids,
        details.mbid && `mbid:${details.mbid}`,
        ...details.isrcs.map(code => `isrc:${code}`),
        details.name,
      ].filter(Boolean)

      for (const key of keys) {
        if (!aliases.has(key)) aliases.set(key, new Set())
        aliases.get(key).add(entry)
      }
    },
  }
}
