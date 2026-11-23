import { createLocalTracks } from '../../src/local-tracks.mjs'
import { browseCollection } from '../../src/library/collection-browse.mjs'
import { createProviderSuite } from '../../src/providers/configuration.mjs'
import { openLibrary } from './library.mjs'

export async function openCollection(catalog, config) {
  const local = catalog ? await openLibrary(catalog) : createLocalTracks([])
  const suite = createProviderSuite(config, {
    readReferenceAudio: (track, options) => local.readAudio(track, options),
  })

  const remote = suite.navidrome
  const isRemote = id => remote && id?.startsWith('navidrome:')
  const tracks = {
    ...local,
    get: (id, options) =>
      isRemote(id) ? remote.get(id, options) : local.get(id, options),
    async readAudio(track, options) {
      return isRemote(track.id)
        ? remote.readAudio(track, options)
        : local.readAudio(track, options)
    },
    browse: options => browseCollection(local, remote, options),
  }

  return { tracks, suite, local, remote }
}
