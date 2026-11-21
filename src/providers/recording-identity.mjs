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

  return { ids: scopedIds(track), mbid, isrcs: new Set(isrcs), name, duration }
}

export function recordingExclusionKeys(track) {
  const { ids, mbid, isrcs } = keysFor(track)
  return [...ids, ...(mbid ? [`mbid:${mbid}`] : []), ...Array.from(isrcs, code => `isrc:${code}`)]
}

function compatibleIdentifiers(left, right) {
  if (left.mbid && right.mbid) return left.mbid === right.mbid
  if (left.isrcs.size && right.isrcs.size) return [...left.isrcs].some(code => right.isrcs.has(code))

  return true
}

function compatibleDuration(left, right) {
  return left === undefined || right === undefined || Math.abs(left - right) <= RECORDING_DURATION_TOLERANCE_SECONDS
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

  function findAll(track, { metadata = true } = {}) {
    const details = keysFor(track)
    const compatible = entry => compatibleIdentifiers(details, entry)

    const direct = matches(details.ids, compatible)
    if (direct.size) return Array.from(direct, entry => entry.value)

    const recording = matches(details.mbid ? [`mbid:${details.mbid}`] : [], compatible)
    if (recording.size) return Array.from(recording, entry => entry.value)

    const isrc = matches(Array.from(details.isrcs, code => `isrc:${code}`), compatible)
    if (isrc.size) return Array.from(isrc, entry => entry.value)
    if (!metadata || !details.name) return []

    const names = matches([details.name], entry =>
      compatible(entry) && compatibleDuration(details.duration, entry.durations.get(details.name)))

    return Array.from(names, entry => entry.value)
  }

  return {
    findAll,
    find(track, options) {
      const candidates = findAll(track, options)

      return candidates.length === 1 ? candidates[0] : undefined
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
        ...Array.from(details.isrcs, code => `isrc:${code}`),
        details.name,
      ].filter(Boolean)

      for (const key of keys) {
        if (!aliases.has(key)) aliases.set(key, new Set())
        aliases.get(key).add(entry)
      }
    },
  }
}

function recordingGroup(rows) {
  return {
    rows,
    mbid: rows.find(row => row.mbid)?.mbid,
    isrcs: new Set(rows.flatMap(row => [...row.isrcs])),
  }
}

function link(matches, left, right) {
  matches.get(left).add(right)
  matches.get(right).add(left)
}

function connectedTo(group, matches, seen) {
  const connected = [group]
  seen.add(group)

  for (const current of connected) {
    for (const other of matches.get(current)) {
      if (seen.has(other)) continue
      seen.add(other)
      connected.push(other)
    }
  }

  return connected
}

function mergeConnected(groups, matches, canMerge) {
  const seen = new Set()
  const result = []

  for (const group of groups) {
    if (seen.has(group)) continue

    const connected = connectedTo(group, matches, seen)
    if (connected.length > 1 && canMerge(connected)) result.push(recordingGroup(connected.flatMap(item => item.rows)))
    else result.push(...connected)
  }

  return result
}

function groupByAlias(groups, aliases, canMerge) {
  const firstByAlias = new Map()
  const matches = new Map(groups.map(group => [group, new Set()]))

  for (const group of groups) {
    for (const alias of aliases(group)) {
      const first = firstByAlias.get(alias)

      if (!first) firstByAlias.set(alias, group)
      else if (first !== group) link(matches, first, group)
    }
  }

  return mergeConnected(groups, matches, canMerge)
}

function linkMatchingMetadata(bucket, matches) {
  for (let i = 0; i < bucket.length; i++) {
    const left = bucket[i]

    for (let j = i + 1; j < bucket.length; j++) {
      const right = bucket[j]
      if (left.group === right.group || !compatibleDuration(left.duration, right.duration)) continue

      if (compatibleIdentifiers(left.group, right.group)) link(matches, left.group, right.group)
    }
  }
}

function groupByMetadata(groups) {
  const byName = new Map()
  const matches = new Map(groups.map(group => [group, new Set()]))

  for (const group of groups) {
    for (const { name, duration } of group.rows) {
      if (!name) continue
      if (!byName.has(name)) byName.set(name, [])
      byName.get(name).push({ group, duration })
    }
  }

  for (const bucket of byName.values()) linkMatchingMetadata(bucket, matches)

  // Weak metadata must agree across the component. A bridge with missing identifiers or
  // duration cannot choose between two conflicting versions based on catalog order.
  return mergeConnected(groups, matches, connected =>
    connected.every(group => matches.get(group).size === connected.length - 1))
}

export function groupRecordings(tracks) {
  const entries = tracks.map((track, position) => recordingGroup([{ ...keysFor(track), track, position }]))

  const scoped = groupByAlias(entries, group => group.rows.flatMap(row => row.ids), connected =>
    connected.every(group => connected.every(other => compatibleIdentifiers(group, other))))
  const recordings = groupByAlias(scoped, group => group.mbid ? [group.mbid] : [], () => true)
  const codes = groupByAlias(recordings, group => group.isrcs, connected =>
    new Set(connected.map(group => group.mbid).filter(Boolean)).size <= 1)

  return groupByMetadata(codes)
    .map(group => group.rows.sort((left, right) => left.position - right.position))
    .sort((left, right) => left[0].position - right[0].position)
    .map(rows => rows.map(row => row.track))
}
