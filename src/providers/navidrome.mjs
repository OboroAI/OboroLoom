import { createHash } from 'node:crypto'
import { boundedLimit, interleave, ranked } from './candidates.mjs'
import { createSubsonicClient } from './navidrome-client.mjs'
import { createNavidromeLibrary } from './navidrome-library.mjs'

export function createNavidrome(config = {}, options) {
  const { call, stream } = createSubsonicClient(config, options)
  const scope = JSON.stringify([
    config.url?.replace(/\/+$/, ''),
    config.username,
    String(config.musicFolderId ?? ''),
  ])
  const prefix = `navidrome:${createHash('sha256').update(scope).digest('hex').slice(0, 16)}:`
  let extensions
  const folder =
    config.musicFolderId == null ? undefined : String(config.musicFolderId)
  const remoteId = id =>
    typeof id === 'string' && id.startsWith(prefix)
      ? id.slice(prefix.length)
      : undefined
  function track(row, source = 'navidrome', rank = 0) {
    if (!row?.id || !row.title || !row.artist || row.isVideo || row.isDir)
      return
    const id = prefix + row.id
    return ranked(
      {
        id,
        remoteId: String(row.id),
        navidromeId: id,
        title: row.title,
        artist: row.artist,
        album: row.album,
        albumId: row.albumId,
        artistId: row.artistId,
        genre: row.genre,
        duration: row.duration,
        recordingMbid: row.musicBrainzId,
        isrcs: Array.isArray(row.isrc) ? row.isrc : row.isrc ? [row.isrc] : [],
        artistMbids: (row.artists ?? [])
          .map(artist => artist.musicBrainzId)
          .filter(Boolean),
        audioSource: 'navidrome',
        audioSourceId: id,
        provider: 'navidrome',
        hasAudio: true,
        canPreview: true,
      },
      source,
      rank,
    )
  }

  const { browse, songs } = createNavidromeLibrary({
    call,
    folder,
    prefix,
    track,
  })

  async function allowed(row, signal) {
    if (!folder) return true
    if (row.musicFolderId != null) return String(row.musicFolderId) === folder
    // The standard Child response omits library membership. Verify via a folder-scoped search.
    const rows = await songs(row.title, 500, signal)
    return rows.some(other => String(other.id) === String(row.id))
  }

  async function get(id, { signal } = {}) {
    const remote = remoteId(id)
    if (!remote) return
    const row = (await call('getSong', { id: remote }, signal)).song
    if (row && String(row.id) === remote && (await allowed(row, signal)))
      return track(row)
  }

  async function supportsSonic(signal) {
    extensions ??=
      (await call('getOpenSubsonicExtensions', {}, signal))
        .openSubsonicExtensions ?? []
    return extensions.some(
      entry => entry.name === 'sonicSimilarity' && entry.versions?.includes(1),
    )
  }

  async function scopedRows(rows, source, signal) {
    const tracks = []
    for (const [i, row] of rows.entries()) {
      const value = track(row, source, i)
      if (value && (await allowed(row, signal))) tracks.push(value)
    }
    return tracks
  }

  async function sonicSimilar(id, count, signal) {
    if (!(await supportsSonic(signal))) return []
    const value = await call('getSonicSimilarTracks', { id, count }, signal)
    return scopedRows(
      (value.sonicMatch ?? []).map(row => row.entry),
      'navidrome-sonic',
      signal,
    )
  }

  async function similar(id, count, signal) {
    const value = await call('getSimilarSongs2', { id, count }, signal)
    return scopedRows(
      value.similarSongs2?.song ?? [],
      'navidrome-similar',
      signal,
    )
  }

  return {
    browse,
    get,
    supportsSonic,
    check: async signal => {
      await call('ping', {}, signal)
      if (folder) {
        const { musicFolders } = await call('getMusicFolders', {}, signal)
        if (
          !musicFolders?.musicFolder?.some(item => String(item.id) === folder)
        )
          throw new Error('Selected Navidrome library unavailable')
      }
      return 'Navidrome connected'
    },
    async findSonicPath({ fromId, toId, steps = 4, signal }) {
      const [from, to] = await Promise.all([
        get(fromId, { signal }),
        get(toId, { signal }),
      ])
      if (!from || !to)
        throw new Error('Path endpoints must be in the selected library')
      if (!(await supportsSonic(signal)))
        throw new Error('Server does not advertise sonicSimilarity')
      const value = await call(
        'findSonicPath',
        {
          startSongId: from.remoteId,
          endSongId: to.remoteId,
          count: boundedLimit(Number(steps) + 2),
        },
        signal,
      )
      const tracks = await scopedRows(
        (value.sonicMatch ?? []).map(row => row.entry),
        'navidrome-path',
        signal,
      )
      if (tracks[0]?.id !== fromId || tracks.at(-1)?.id !== toId)
        throw new Error('Server returned an incomplete sonic path')
      return tracks.map(track => track.id)
    },
    async readAudio(value, { signal } = {}) {
      const found = await get(value.audioSourceId ?? value.id, { signal })
      return found ? stream(found.remoteId, signal) : null
    },
    async search({ query = '', seed, explicitGenre, limit, signal } = {}) {
      const count = boundedLimit(limit)
      const id = remoteId(seed?.navidromeId ?? seed?.id)
      const branches = [
        songs(explicitGenre || query, count, signal).then(rows =>
          rows
            .map((row, i) => track(row, 'navidrome-library', i))
            .filter(Boolean),
        ),
      ]
      if (id) {
        const checked = get(prefix + id, { signal })
        branches.push(
          checked.then(hit => (hit ? similar(id, count, signal) : [])),
        )
        if (config.sonic === true)
          branches.push(
            checked.then(hit => (hit ? sonicSimilar(id, count, signal) : [])),
          )
      }
      const settled = await Promise.allSettled(branches)
      signal?.throwIfAborted()
      return {
        tracks: interleave(
          settled.filter(r => r.status === 'fulfilled').map(r => r.value),
        ),
        warnings: settled
          .filter(r => r.status === 'rejected')
          .map(r => r.reason.message),
        providers: [
          {
            id: 'navidrome',
            name: 'Navidrome',
            enabled: true,
            configured: true,
            role: 'library',
            audio: true,
          },
        ],
      }
    },
  }
}
