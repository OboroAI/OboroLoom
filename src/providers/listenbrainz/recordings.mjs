import { LISTENBRAINZ_METADATA_BATCH } from '../../constants/catalog.mjs'
import { problem, warning } from './response.mjs'

export const text = value =>
  typeof value === 'string' ? value.trim().slice(0, 300) : ''
export const isMusicBrainzId = value =>
  typeof value === 'string' &&
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)

const normalizeIsrc = value => text(value).toUpperCase().replace(/-/g, '')
const validIsrc = value => /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(value)

function asTrack(row, item) {
  const title = text(item?.recording?.name)
  const artist = text(item?.artist?.name)
  if (!title || !artist) return

  const codes = Array.isArray(item.recording.isrcs) ? item.recording.isrcs : []
  const isrcs = [...new Set(codes.map(normalizeIsrc).filter(validIsrc))].slice(
    0,
    8,
  )

  const artists = Array.isArray(item.artist.artists) ? item.artist.artists : []
  const artistMbids = artists
    .map(value => value.artist_mbid)
    .filter(isMusicBrainzId)
    .slice(0, 8)

  return {
    ...row,
    title,
    artist,
    duration: Math.max(0, Number(item.recording.length) || 0) / 1000,
    artistMbids,
    ...(isrcs.length ? { isrc: isrcs[0], isrcs } : {}),
  }
}

export async function loadRecordings(selected, request, warnings, signal) {
  const tracks = []
  // Recording metadata can be looked up anonymously by MBID.
  for (
    let start = 0;
    start < selected.length;
    start += LISTENBRAINZ_METADATA_BATCH
  ) {
    signal?.throwIfAborted()
    const batch = selected.slice(start, start + LISTENBRAINZ_METADATA_BATCH)

    try {
      const metadata = await request(
        '/1/metadata/recording/',
        {
          recording_mbids: batch.map(row => row.recordingMbid).join(','),
          inc: 'artist',
        },
        signal,
      )

      if (
        !metadata ||
        typeof metadata !== 'object' ||
        Array.isArray(metadata)
      ) {
        throw problem('ListenBrainz: неверный формат метаданных записей.')
      }

      let missing = 0
      for (const row of batch) {
        const track = asTrack(row, metadata[row.recordingMbid])
        if (track) tracks.push(track)
        else missing++
      }

      if (missing)
        warnings.push(
          `ListenBrainz: у ${missing} записей нет метаданных для точного сопоставления.`,
        )
    } catch (cause) {
      signal?.throwIfAborted()
      warnings.push(
        warning(
          cause,
          'ListenBrainz: не удалось загрузить метаданные записей.',
        ),
      )
    }
  }

  return tracks
}
