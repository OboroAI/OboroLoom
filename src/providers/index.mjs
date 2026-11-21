import { CATALOG_LIMIT, MUSICBRAINZ_RECORDING_URL } from '../constants/catalog.mjs'
import { createCandidateExclusion } from './exclusions.mjs'
import { discoveryGenreTerms } from './genres.mjs'
import { createListenBrainz, isMusicBrainzId } from './listenbrainz.mjs'

export function createDiscoveryProviders({ listenbrainz = createListenBrainz() } = {}) {
  return {
    async search({
      seed, reference = seed, query = '', explicitGenre = '', profile, limit = CATALOG_LIMIT, signal, excludeIdentities,
    } = {}) {
      const genres = [...new Set([
        explicitGenre.trim().toLowerCase().slice(0, 100),
        ...discoveryGenreTerms(profile, query),
      ].filter(Boolean))].slice(0, 2)

      const { tracks, warnings } = await listenbrainz.search({ seed, genres, limit, signal })
      const isExcluded = createCandidateExclusion({ reference, excludeIdentities })

      return {
        tracks: tracks.filter(track => !isExcluded(track)).map(track => ({
          ...track,
          id: track.recordingMbid,
          ...(isMusicBrainzId(track.recordingMbid) && { url: MUSICBRAINZ_RECORDING_URL + track.recordingMbid }),
          catalogScore: Math.max(0, ...Object.values(track.catalogRanks).map(rank => 1 / rank)),
        })),
        warnings,
        providers: [listenbrainz.status()],
      }
    },
  }
}
