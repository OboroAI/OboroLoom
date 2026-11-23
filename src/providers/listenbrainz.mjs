import {
  LISTENBRAINZ_MAX_CANDIDATES,
  LISTENBRAINZ_TIMEOUT_MS,
} from '../constants/catalog.mjs'
import { APPLICATION_AGENT } from '../constants/providers.mjs'
import { createMusicBrainz } from './musicbrainz.mjs'
import { loadRadio } from './listenbrainz/radio.mjs'
import { loadRecordings, text } from './listenbrainz/recordings.mjs'
import { createRequest } from './listenbrainz/response.mjs'

export { seedArtistMbid } from './listenbrainz/radio.mjs'
export { isMusicBrainzId } from './listenbrainz/recordings.mjs'

// Public, anonymous radio and recording metadata.
// https://listenbrainz.readthedocs.io/en/latest/users/api/core.html
// https://listenbrainz.readthedocs.io/en/latest/users/api/metadata.html
export function createListenBrainz({
  fetchImpl = fetch,
  enabled = true,
  userAgent = APPLICATION_AGENT,
  timeoutMs = LISTENBRAINZ_TIMEOUT_MS,
  resolveSeed,
} = {}) {
  const musicbrainz = createMusicBrainz({ fetchImpl, timeoutMs })
  const request = createRequest({ fetchImpl, userAgent, timeoutMs })

  return {
    enabled: !!enabled,
    status: () => ({
      id: 'listenbrainz',
      name: 'ListenBrainz',
      enabled: !!enabled,
      configured: true,
      audio: false,
      role: 'candidate-discovery',
      authentication: 'none',
    }),

    async search({ seed, genres = [], limit = 24, signal } = {}) {
      signal?.throwIfAborted()
      if (!enabled) return { tracks: [], warnings: [] }

      const wanted = Math.max(
        1,
        Math.min(LISTENBRAINZ_MAX_CANDIDATES, Math.floor(Number(limit) || 24)),
      )
      const tags = [...new Set(genres.map(text).filter(Boolean))].slice(0, 2)

      const identification = []
      if (seed) {
        try {
          seed = await (resolveSeed ?? musicbrainz.resolve)(seed, signal)
        } catch (error) {
          signal?.throwIfAborted()
          identification.push(error.message)
        }
      }

      const { selected, warnings } = await loadRadio(request, {
        seed,
        tags,
        limit: wanted,
        signal,
      })
      const tracks = await loadRecordings(selected, request, warnings, signal)

      return {
        tracks,
        warnings: [...new Set([...identification, ...warnings])].slice(0, 8),
        ...(seed && { resolvedSeed: seed }),
      }
    },
  }
}
