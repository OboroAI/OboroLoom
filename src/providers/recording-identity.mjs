import {
  keysFor,
  compatibleIdentifiers,
  compatibleDuration,
} from './recording-keys.mjs'

export { recordingExclusionKeys } from './recording-keys.mjs'
export { groupRecordings } from './recording-groups.mjs'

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

    const recording = matches(
      details.mbid ? [`mbid:${details.mbid}`] : [],
      compatible,
    )
    if (recording.size) return Array.from(recording, entry => entry.value)

    const isrc = matches(
      Array.from(details.isrcs, code => `isrc:${code}`),
      compatible,
    )
    if (isrc.size) return Array.from(isrc, entry => entry.value)
    if (!metadata || !details.name) return []

    const names = matches(
      [details.name],
      entry =>
        compatible(entry) &&
        compatibleDuration(details.duration, entry.durations.get(details.name)),
    )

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
        entry = {
          value,
          mbid: undefined,
          isrcs: new Set(),
          durations: new Map(),
        }
        entries.set(value, entry)
      }

      entry.mbid ??= details.mbid
      for (const code of details.isrcs) entry.isrcs.add(code)
      if (
        details.name &&
        !entry.durations.has(details.name) &&
        details.duration !== undefined
      ) {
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
