import { boundedLimit } from './candidates.mjs'

export function createNavidromeLibrary({ call, folder, prefix, track }) {
  async function rows(kind, query, count, signal) {
    const params = {
      query,
      musicFolderId: folder,
      songCount: kind === 'track' ? count : 0,
      albumCount: kind === 'album' ? count : 0,
      artistCount: kind === 'artist' ? count : 0,
    }
    const result = await call('search3', params, signal)
    const key = kind === 'track' ? 'song' : kind
    return (result.searchResult3?.[key] ?? []).filter(
      row =>
        folder === undefined ||
        row.musicFolderId == null ||
        String(row.musicFolderId) === folder,
    )
  }

  function group(kind, row) {
    if (!row.id || !row.name) return
    const id = prefix + kind + ':' + row.id
    const entry = {
      id,
      title: row.name,
      provider: 'navidrome',
      remoteId: String(row.id),
    }
    if (kind === 'artist')
      return {
        ...entry,
        artist: row.name,
        artistId: row.id,
        artistMbids: row.musicBrainzId ? [row.musicBrainzId] : [],
        albumCount: row.albumCount,
      }
    return {
      ...entry,
      album: row.name,
      artist: row.artist || '',
      albumId: row.id,
      artistId: row.artistId,
      count: row.songCount,
      releaseMbid: row.musicBrainzId,
    }
  }

  return {
    songs: (query, count, signal) => rows('track', query, count, signal),
    async browse({ query = '', kind = 'track', limit = 100, signal }) {
      if (!['track', 'artist', 'album'].includes(kind))
        throw new TypeError('Unknown library search category')
      const found = await rows(kind, query, boundedLimit(limit, 500), signal)
      return found
        .map((row, i) =>
          kind === 'track'
            ? track(row, 'navidrome-library', i)
            : group(kind, row),
        )
        .filter(Boolean)
    },
  }
}
