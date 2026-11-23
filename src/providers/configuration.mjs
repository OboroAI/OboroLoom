import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { createAcoustId } from './acoustid.mjs'
import { boundedLimit, interleave, providerStatus } from './candidates.mjs'
import { checkProviderConnection } from './check.mjs'
import { createDeezer } from './deezer.mjs'
import { createEnrichment } from './enrichment.mjs'
import { createDiscoveryProviders } from './index.mjs'
import { createLastFm } from './lastfm.mjs'
import { createListenBrainz } from './listenbrainz.mjs'
import { createMusicBrainz, recordingId } from './musicbrainz.mjs'
import { createNavidrome } from './navidrome.mjs'
import { createOpenAudio } from './open-audio.mjs'
import { createSpotifyLinks } from './spotify-links.mjs'

export async function loadProviderConfig(
  path = process.env.OBORO_PROVIDERS_FILE,
) {
  if (!path) return {}
  return resolveProviderConfig(await readProviderConfig(path), path)
}

export async function readProviderConfig(path) {
  const text = await readFile(path, 'utf8')
  let config
  try {
    config = JSON.parse(text)
  } catch {
    throw new Error('Invalid JSON in the providers file')
  }
  if (!config || typeof config !== 'object' || Array.isArray(config))
    throw new Error('Provider configuration must be a JSON object')
  return config
}

export function resolveProviderConfig(config, path) {
  if (
    typeof config.openAudio?.manifest !== 'string' ||
    !config.openAudio.manifest
  )
    return config

  return {
    ...config,
    openAudio: {
      ...config.openAudio,
      manifest: resolve(dirname(path), config.openAudio.manifest),
    },
  }
}

export function createProviderSuite(config = {}, options = {}) {
  const lbEnabled =
    config.listenbrainz !== false && config.listenbrainz?.enabled !== false
  const musicbrainz = createMusicBrainz(options)
  const acoustid = createAcoustId(config.acoustid, options)
  const listenbrainz = createListenBrainz({
    ...options,
    enabled: lbEnabled,
    resolveSeed: async (seed, signal) => {
      const enriched = await musicbrainz.resolve(seed, signal)
      return recordingId(enriched)
        ? enriched
        : acoustid.resolve(enriched, signal)
    },
  })

  const lb = createDiscoveryProviders({ listenbrainz })
  const navidrome = createNavidrome(config.navidrome, options)
  const lastfm = createLastFm(config.lastfm, options)
  const deezer = createDeezer(config.deezer, options)
  const spotify = createSpotifyLinks(config.spotify, options)
  const openAudio = createOpenAudio(config.openAudio, options)

  const list = [
    {
      status: listenbrainz.status(),
      ...lb,
    },
    {
      status: providerStatus(
        'acoustid',
        'AcoustID',
        config.acoustid,
        config.acoustid?.clientKey,
        'fingerprint-lookup',
        'application-key',
      ),
      ...acoustid,
    },
    {
      status: providerStatus(
        'lastfm',
        'Last.fm',
        config.lastfm,
        config.lastfm?.apiKey,
        'candidate-discovery',
        'api-key',
      ),
      ...lastfm,
    },
    {
      status: providerStatus(
        'deezer',
        'Deezer',
        config.deezer,
        true,
        'metadata-widget',
        'approved-access',
      ),
      ...deezer,
    },
    {
      status: providerStatus(
        'spotify',
        'Spotify',
        config.spotify,
        config.spotify?.clientId &&
          config.spotify?.clientSecret &&
          /^[A-Z]{2}$/.test(config.spotify?.market || ''),
        'catalog-links',
        'client-credentials',
      ),
      ...spotify,
    },
    {
      status: providerStatus(
        'open-audio',
        'Open audio',
        config.openAudio,
        true,
        'licensed-audio',
        'none',
        true,
      ),
      ...openAudio,
    },
    {
      status: providerStatus(
        'navidrome',
        'Navidrome',
        config.navidrome,
        config.navidrome?.url &&
          config.navidrome?.username &&
          config.navidrome?.password,
        'library',
        'subsonic',
        true,
      ),
      ...navidrome,
    },
  ]
  function read(track, options, playback) {
    if (track.audioSource === 'open-audio' && config.openAudio?.enabled)
      return openAudio.readAudio(track, { ...options, playback })
    if (track.audioSource === 'navidrome' && config.navidrome?.enabled)
      return navidrome.readAudio(track, options)
    return Promise.resolve(null)
  }

  return {
    online: {
      async search(input = {}) {
        const active = list.filter(
          provider => provider.status.enabled && provider.search,
        )
        const responses = await Promise.allSettled(
          active.map(provider => provider.search(input)),
        )
        input.signal?.throwIfAborted()
        const warnings = []
        const groups = []
        let resolvedSeed
        for (const response of responses) {
          if (response.status === 'rejected')
            warnings.push(response.reason.message)
          else {
            warnings.push(...(response.value.warnings ?? []))
            groups.push(response.value.tracks)
            resolvedSeed ??= response.value.resolvedSeed
          }
        }
        return {
          tracks: interleave(groups).slice(
            0,
            boundedLimit(input.limit) * (groups.length || 1),
          ),
          warnings,
          resolvedSeed,
          providers: active.map(provider => provider.status),
        }
      },
    },
    getCandidateAudio: (track, options) => read(track, options, false),
    readPlaybackAudio: (track, options) => read(track, options, true),
    enrich: createEnrichment({
      config: { ...config, listenbrainz: lbEnabled },
      musicbrainz,
      lastfm,
      spotify,
      deezerEnabled: config.deezer?.enabled,
    }),
    navidrome: config.navidrome?.enabled ? navidrome : undefined,
    status: () => list.map(provider => ({ ...provider.status })),
    async check(id, { signal, allowDisabled = false } = {}) {
      const provider = list.find(
        value =>
          value.status.id === id ||
          (id === 'openAudio' && value.status.id === 'open-audio'),
      )
      if (!provider) throw new Error('Unknown provider')
      if (!provider.status.enabled && !allowDisabled)
        throw new Error('Provider is disabled')
      if (!provider.status.configured)
        throw new Error(
          `${provider.status.name} credentials or settings are incomplete`,
        )
      return checkProviderConnection(
        provider.status.id,
        config,
        options,
        signal,
      )
    },
  }
}
