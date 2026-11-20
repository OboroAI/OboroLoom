import * as coreApi from "../../src/index.mjs"
import { createDiscoveryProviders } from "../../src/providers/index.mjs"
import { openLocalAnalyzer } from "./audio-setup"
import { discoveryProbe } from "./constants/discovery"
import { countLabel } from "./format"
import type { LocalTracks, MusicCoreApi, Search, Track } from "./types/core"
import type { CandidateProvider, DiscoverySettings } from "./types/discovery"

const { createSearch } = coreApi as unknown as MusicCoreApi

function interleave(local: Track[], online: Track[], limit: number) {
  const tracks = []

  for (let i = 0; tracks.length < limit && i < Math.max(local.length, online.length); i++) {
    if (i < local.length) tracks.push(local[i])
    if (i < online.length && tracks.length < limit) tracks.push(online[i])
  }

  return tracks
}

function combineProviders(tracks: LocalTracks): CandidateProvider {
  const onlineProvider = createDiscoveryProviders()

  return {
    async search(input) {
      const local = tracks.search(input)
      const online = await onlineProvider.search(input)

      return {
        tracks: interleave(local.tracks, online.tracks, input.limit),
        providers: [...(local.providers ?? []), ...online.providers],
        warnings: [...(local.warnings ?? []), ...online.warnings],
      }
    },
  }
}

export async function verifyListenBrainz(signal: AbortSignal) {
  const request = { query: discoveryProbe, limit: 1, signal }
  const result = await createDiscoveryProviders().search(request)
  if (!result.tracks.length && result.warnings.length) throw new Error(result.warnings.join(" · "))

  return `Connected · ${countLabel(result.tracks.length, "sample match", "sample matches")}`
}

export function createDiscovery(tracks: LocalTracks, hasAudio: boolean, settings: DiscoverySettings) {
  const providers = settings.listenBrainz ? combineProviders(tracks) : tracks
  const { model, depth } = settings
  const acousticModel = hasAudio && model !== "metadata" ? model : undefined
  const analyzer = acousticModel ? openLocalAnalyzer(settings) : undefined

  const search = createSearch({
    tracks, providers, analyzer,
    getCandidateAudio: (track, options) =>
      track.candidateSources?.includes("local") ? tracks.readAudio(track, options) : Promise.resolve(null),
  })
  const run: Search = (input) => search({ ...input, model: acousticModel, depth })

  return {
    search: run,
    close: async () => { await analyzer?.close() },
  }
}
