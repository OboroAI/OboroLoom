import * as coreApi from "../../src/index.mjs"
import { createDiscoveryProviders } from "../../src/providers/index.mjs"
import { openLocalAnalyzer } from "./audio-setup"
import { discoveryProbe } from "./constants/discovery"
import { countLabel } from "./format"
import type { LocalTracks, MusicCoreApi, Search } from "./types/core"
import type { DiscoverySettings } from "./types/discovery"

const { combineProviders, createSearch } = coreApi as unknown as MusicCoreApi

export async function verifyListenBrainz(signal: AbortSignal) {
  const request = { query: discoveryProbe, limit: 1, signal }
  const result = await createDiscoveryProviders().search(request)
  if (!result.tracks.length && result.warnings.length) throw new Error(result.warnings.join(" · "))

  return `Connected · ${countLabel(result.tracks.length, "sample match", "sample matches")}`
}

export function createDiscovery(tracks: LocalTracks, hasAudio: boolean, settings: DiscoverySettings) {
  const providers = settings.listenBrainz
    ? combineProviders({ local: tracks, online: createDiscoveryProviders() })
    : tracks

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
