import { createAcoustId } from './acoustid.mjs'
import { createDeezer } from './deezer.mjs'
import { createDiscoveryProviders } from './index.mjs'
import { createLastFm } from './lastfm.mjs'
import { createListenBrainz } from './listenbrainz.mjs'
import { createNavidrome } from './navidrome.mjs'
import { createOpenAudio } from './open-audio.mjs'
import { createSpotifyLinks } from './spotify-links.mjs'

export async function checkProviderConnection(id, config, options, signal) {
  signal?.throwIfAborted()

  if (id === 'listenbrainz') {
    const listenbrainz = createListenBrainz({ ...options, enabled: true })
    const probe = createDiscoveryProviders({ listenbrainz })
    const result = await probe.search({ query: 'ambient', limit: 1, signal })

    if (!result.tracks.length && result.warnings.length) {
      throw new Error(result.warnings.join(' · '))
    }

    return result.tracks.length
      ? 'ListenBrainz search verified'
      : 'ListenBrainz connected · no sample matches'
  }

  // Probes use fresh adapters; enabling a probe never enables the search provider.
  const settings = {
    ...config[id === 'open-audio' ? 'openAudio' : id],
    enabled: true,
  }
  let provider

  switch (id) {
    case 'acoustid':
      provider = createAcoustId(settings, options)
      break
    case 'lastfm':
      provider = createLastFm(settings, options)
      break
    case 'deezer':
      provider = createDeezer(settings, options)
      break
    case 'spotify':
      provider = createSpotifyLinks(settings, options)
      break
    case 'navidrome':
      provider = createNavidrome(settings, options)
      break
    case 'open-audio':
      provider = createOpenAudio(settings, options)
      break
    default:
      throw new Error('Unknown provider')
  }

  return provider.check(signal)
}
