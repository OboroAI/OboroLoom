import { LABS_ALGORITHM, LABS_ORIGIN } from '../../constants/providers.mjs'
import { isMusicBrainzId } from './recordings.mjs'
import { problem } from './response.mjs'

export async function similarRecordings(request, mbid, limit, signal) {
  const rows = await request(
    '/similar-recordings/json',
    { recording_mbids: mbid, algorithm: LABS_ALGORITHM },
    signal,
    LABS_ORIGIN,
  )
  if (!Array.isArray(rows))
    throw problem('ListenBrainz Labs: неверный формат similar-recordings.')
  const best = new Map()
  for (const row of rows) {
    if (!isMusicBrainzId(row?.recording_mbid) || !Number.isFinite(row.score))
      continue
    const id = row.recording_mbid.toLowerCase()
    if (id !== mbid && (!best.has(id) || best.get(id).score < row.score))
      best.set(id, row)
  }

  const sorted = [...best.values()].sort(
    (a, b) =>
      b.score - a.score || a.recording_mbid.localeCompare(b.recording_mbid),
  )
  return { source: 'listenbrainz-recording', rows: sorted.slice(0, limit) }
}
