import { cosine } from '../ranking/similarity.mjs'

function nearestUnused(available, path, direction) {
  let best
  let max = -Infinity
  for (const row of available) {
    if (path.includes(row.id)) continue
    const score = cosine(direction, row.embedding)
    if (score > max || (score === max && row.id < best)) {
      best = row.id
      max = score
    }
  }

  return best
}

export function findLocalSonicPath(
  entries,
  { fromId, toId, steps = 4, signal } = {},
) {
  if (!Number.isInteger(steps) || steps < 0 || steps > 64)
    throw new Error('Sonic Path accepts 0–64 intermediate tracks')
  const origin = entries.find(row => row.id === fromId)
  const end = entries.find(row => row.id === toId)
  if (!origin?.version || origin.version !== end?.version)
    throw new Error('Endpoints need indexed vectors of the same version')
  if (origin.id === end.id) return [fromId]
  const normalize = vector => {
    const norm = Math.hypot(...vector)
    if (!norm) throw new Error('Empty indexed vector')
    return vector.map(v => v / norm)
  }

  const start = normalize(origin.embedding)
  const target = normalize(end.embedding)
  if (start.length !== target.length)
    throw new Error('Incompatible indexed vectors')
  const available = entries.filter(
    row =>
      row.version === origin.version && row.id !== fromId && row.id !== toId,
  )
  const count = Math.min(steps, available.length)
  const path = [fromId]
  for (let i = 1; i <= count; i++) {
    signal?.throwIfAborted()
    const t = i / (count + 1)
    const mix = start.map((value, j) => (1 - t) * value + t * target[j])
    const direction = mix.some(v => Math.abs(v) > 1e-10) ? mix : start
    const best = nearestUnused(available, path, direction)
    if (best) path.push(best)
  }

  return [...path, toId]
}
