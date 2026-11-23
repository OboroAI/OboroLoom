import {
  CANDIDATE_OVERFETCH_FACTOR,
  ONLINE_CATALOG_UNAVAILABLE,
  ONLINE_SOURCE,
} from '../constants/candidate-pool.mjs'
import {
  CANONICAL_CANDIDATES,
  CATALOG_LIMIT,
  LOCAL_TRACKS_STATUS,
} from '../constants/catalog.mjs'
import { groupCandidates } from './exclusions.mjs'
import {
  trackWithRank,
  rankedTracks,
  isLibraryRecording,
  canonicalTracks,
} from './candidate-metadata.mjs'
import {
  interleave,
  chooseCandidates,
  scoreSelected,
} from './candidate-selection.mjs'

async function findAdditionalLocalTracks(
  local,
  localTracks,
  onlineTracks,
  signal,
) {
  if (!local.findRecordings) return []

  const ids = new Set(localTracks.map(track => track.id))
  const additional = []

  for (const candidate of onlineTracks) {
    signal?.throwIfAborted()
    const matches = await local.findRecordings(candidate, { signal })

    for (const track of matches) {
      if (ids.has(track.id)) continue

      ids.add(track.id)
      additional.push(trackWithRank(track, LOCAL_TRACKS_STATUS.id))
    }
  }

  return additional
}

async function searchOnline(online, options) {
  try {
    return await online.search(options)
  } catch {
    options.signal?.throwIfAborted()
    return { tracks: [], warnings: [ONLINE_CATALOG_UNAVAILABLE] }
  }
}

export function combineProviders({ local, online }) {
  return {
    async search(input = {}) {
      input.signal?.throwIfAborted()

      const limit = Math.max(0, Math.floor(input.limit ?? CATALOG_LIMIT))
      const options = {
        ...input,
        limit: limit * CANDIDATE_OVERFETCH_FACTOR,
        reference: null,
        excludeIdentities: new Set(),
      }
      const [fromLocal, fromOnline] = await Promise.all([
        local.search(options),
        searchOnline(online, options),
      ])
      input.signal?.throwIfAborted()

      const onlineSource = fromOnline.providers?.[0]?.id ?? ONLINE_SOURCE
      const localTracks = rankedTracks(fromLocal.tracks, LOCAL_TRACKS_STATUS.id)
      const onlineTracks = rankedTracks(fromOnline.tracks, onlineSource)
      const additionalLocal = await findAdditionalLocalTracks(
        local,
        localTracks,
        onlineTracks,
        input.signal,
      )
      input.signal?.throwIfAborted()

      const recordings = groupCandidates(
        [...localTracks, ...additionalLocal, ...onlineTracks],
        {
          reference:
            input.reference && input.reference !== input.seed
              ? input.reference
              : (fromOnline.resolvedSeed ?? input.reference ?? input.seed),
          excludeIdentities: input.excludeIdentities,
        },
      )
      const eligible = input.hideLibrary
        ? recordings.filter(group => !group.some(isLibraryRecording))
        : recordings
      const canonical = canonicalTracks(eligible)
      // Local matches outside the search results keep their online candidate's position.
      const groups = [localTracks, onlineTracks].map(group =>
        group.map(track => canonical.get(track)).filter(Boolean),
      )

      const audioLimit = input.acoustic
        ? Math.min(input.analysisLimit ?? limit, limit)
        : 0
      const selected = chooseCandidates(interleave(groups), limit, audioLimit)
      const localIds = [...localTracks, ...additionalLocal].map(
        track => track.id,
      )
      const tracks = scoreSelected(selected, localIds, onlineSource)

      return {
        [CANONICAL_CANDIDATES]: true,
        tracks,
        providers: [
          ...(fromLocal.providers ?? []),
          ...(fromOnline.providers ?? []),
        ],
        warnings: [
          ...new Set([
            ...(fromLocal.warnings ?? []),
            ...(fromOnline.warnings ?? []),
          ]),
        ],
      }
    },
  }
}
