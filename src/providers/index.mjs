import { CATALOG_LIMIT } from '../constants/catalog.mjs'
import { identity } from '../ranking.mjs'
import { discoveryGenreTerms } from './genres.mjs'
import { createListenBrainz } from './listenbrainz.mjs'

export function createDiscoveryProviders({ listenbrainz = createListenBrainz() } = {}) {
  return {
    async search({
      seed, query = '', explicitGenre = '', profile, limit = CATALOG_LIMIT, signal, excludeIdentities = new Set(),
    } = {}) {
      const genres = [...new Set([
        explicitGenre.trim().toLowerCase().slice(0, 100),
        ...discoveryGenreTerms(profile, query),
      ].filter(Boolean))].slice(0, 2)

      const { tracks, warnings } = await listenbrainz.search({ seed, genres, limit, signal })

      const excluded = new Set(excludeIdentities)
      if (seed) excluded.add(identity(seed))

      return {
        tracks: tracks.filter(track => !excluded.has(identity(track))).map(track => ({
          ...track,
          id: track.recordingMbid,
          catalogScore: Math.max(0, ...Object.values(track.catalogRanks).map(rank => 1 / rank)),
        })),
        warnings,
        providers: [listenbrainz.status()],
      }
    },
  }
}
