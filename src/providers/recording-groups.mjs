import {
  keysFor,
  compatibleIdentifiers,
  compatibleDuration,
} from './recording-keys.mjs'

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
    if (connected.length > 1 && canMerge(connected))
      result.push(recordingGroup(connected.flatMap(item => item.rows)))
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
      if (
        left.group === right.group ||
        !compatibleDuration(left.duration, right.duration)
      )
        continue

      if (compatibleIdentifiers(left.group, right.group))
        link(matches, left.group, right.group)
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
    connected.every(group => matches.get(group).size === connected.length - 1),
  )
}

export function groupRecordings(tracks) {
  const entries = tracks.map((track, position) =>
    recordingGroup([{ ...keysFor(track), track, position }]),
  )

  const scoped = groupByAlias(
    entries,
    group => group.rows.flatMap(row => row.ids),
    connected =>
      connected.every(group =>
        connected.every(other => compatibleIdentifiers(group, other)),
      ),
  )
  const recordings = groupByAlias(
    scoped,
    group => (group.mbid ? [group.mbid] : []),
    () => true,
  )
  const codes = groupByAlias(
    recordings,
    group => group.isrcs,
    connected =>
      new Set(connected.map(group => group.mbid).filter(Boolean)).size <= 1,
  )

  return groupByMetadata(codes)
    .map(group =>
      group.rows.sort((left, right) => left.position - right.position),
    )
    .sort((left, right) => left[0].position - right[0].position)
    .map(rows => rows.map(row => row.track))
}
