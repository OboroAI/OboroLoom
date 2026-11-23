import { createHash } from 'node:crypto'
import { CATALOG_LIMIT } from '../constants/catalog.mjs'
import { normalizedName } from '../text.mjs'

export function ranked(track, source, position) {
  return {
    ...track,
    candidateSources: [source],
    catalogRanks: { [source]: position + 1 },
    catalogScore: 1 / (position + 1),
  }
}

export function stableId(source, artist, title) {
  const key = JSON.stringify([normalizedName(artist), normalizedName(title)])
  return `${source}:${createHash('sha256').update(key).digest('hex').slice(0, 24)}`
}

export function boundedLimit(value, max = 96) {
  return Math.max(1, Math.min(max, Math.floor(Number(value) || CATALOG_LIMIT)))
}

export function interleave(groups) {
  const output = []
  const count = Math.max(0, ...groups.map(group => group.length))
  for (let i = 0; i < count; i++) {
    for (const group of groups) if (group[i]) output.push(group[i])
  }

  return output
}

export function providerStatus(
  id,
  name,
  config,
  configured,
  role,
  authentication,
  audio = false,
) {
  return {
    id,
    name,
    enabled: config?.enabled === true,
    configured: Boolean(configured),
    role,
    authentication,
    audio,
  }
}
