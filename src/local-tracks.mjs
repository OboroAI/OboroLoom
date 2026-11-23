import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { createFullText } from './library/full-text.mjs'
import {
  fileWaveform,
  readFileFragment,
  readLocalAudio,
} from './library/file-audio.mjs'
import {
  browseLibrary,
  libraryScore,
  metadataFields,
  searchText,
  words,
} from './library/browse.mjs'
import { CATALOG_LIMIT, LOCAL_TRACKS_STATUS } from './constants/catalog.mjs'
import { createCandidateExclusion } from './providers/exclusions.mjs'
import {
  createRecordingIndex,
  groupRecordings,
} from './providers/recording-identity.mjs'
function candidateScore(
  record,
  { searchQuery, terms, requestedGenre, preferredGenres, acoustic },
) {
  const textScore = libraryScore(
    record,
    String(searchQuery || '').toLowerCase(),
    terms,
  )
  const matchesGenre =
    requestedGenre && record.fields.genre.includes(requestedGenre)
  const catalogScore =
    textScore +
    Number(Boolean(matchesGenre)) +
    Number(preferredGenres.some(genre => record.fields.genre.includes(genre)))
  if (!acoustic && (requestedGenre ? !matchesGenre : !textScore)) {
    return null
  }

  return catalogScore
}

function localCandidate(record) {
  return {
    ...record.track,
    candidateSources: [LOCAL_TRACKS_STATUS.id],
    hasAudio: record.file !== undefined,
    canPreview: record.file !== undefined,
  }
}

function indexRecordings(records) {
  const candidates = Array.from(records.values(), localCandidate)
  const index = createRecordingIndex()

  for (const group of groupRecordings(candidates)) {
    for (const track of group) index.add(track, group)
  }

  return index
}

export function createLocalTracks(entries, { root = process.cwd() } = {}) {
  const records = new Map()
  let recordings
  let fullText

  for (const { file, importSource: _importSource, ...track } of entries) {
    const requiredFields = [track.id, track.title, track.artist]

    if (
      !requiredFields.every(value => typeof value === 'string' && value.trim())
    ) {
      throw new TypeError(
        'Local tracks need a nonempty string id, title and artist',
      )
    }

    if (records.has(track.id)) {
      throw new TypeError(`Duplicate local track id: ${track.id}`)
    }

    if (file !== undefined && (typeof file !== 'string' || !file.trim())) {
      throw new TypeError('The local track file must be a nonempty path')
    }

    const fields = metadataFields(track)
    records.set(track.id, {
      track: Object.freeze(track),
      file: file === undefined ? undefined : resolve(root, file),
      fields,
    })
  }

  const locate = id => records.get(typeof id === 'string' ? id : id?.id)?.file

  return {
    browse(options = {}) {
      const query = String(options.query || '').trim()
      const source = query
        ? (fullText ??= createFullText(records))(query, options.kind)
        : records.values()
      return browseLibrary(source, options)
    },

    audioIds() {
      return [...records.values()]
        .filter(record => record.file)
        .map(record => record.track.id)
    },

    async fingerprint(id, { signal } = {}) {
      signal?.throwIfAborted()
      const path = locate(id)
      if (!path) return
      const info = await stat(path, { bigint: true })
      return createHash('sha256')
        .update(
          [
            path,
            info.dev,
            info.ino,
            info.size,
            info.ctimeNs,
            info.mtimeNs,
          ].join('|'),
        )
        .digest('hex')
    },

    async audioFile(id, { signal } = {}) {
      signal?.throwIfAborted()
      const path = locate(id)
      if (!path) return null
      const info = await stat(path)
      return info.isFile() ? { path, size: info.size } : null
    },

    readFragment(track, fragment, { signal } = {}) {
      const path = locate(track)
      if (path) return readFileFragment(path, fragment, signal)
    },

    waveform(track, { signal } = {}) {
      const path = locate(track)
      if (path) return fileWaveform(path, signal)
    },

    get(id, { signal } = {}) {
      signal?.throwIfAborted()

      return records.get(id)?.track
    },

    findRecordings(track, { signal } = {}) {
      signal?.throwIfAborted()
      recordings ??= indexRecordings(records)

      return recordings.findAll(track).flat()
    },

    async readAudio(track, { signal, fragment } = {}) {
      signal?.throwIfAborted()

      const path = records.get(track.id)?.file

      return path === undefined
        ? null
        : readLocalAudio(path, {
            duration: records.get(track.id).track.duration,
            fragment,
            signal,
          })
    },

    search({
      seed,
      reference = seed,
      query,
      explicitGenre,
      profile,
      limit = CATALOG_LIMIT,
      excludeIdentities,
      acoustic = false,
      acousticScores,
      signal,
    } = {}) {
      const searchQuery = query || seed?.genre || seed?.artist
      const terms = [...new Set(words(searchQuery))]

      const preferredGenres = (profile ?? [])
        .map(({ genre }) => searchText(genre))
        .filter(Boolean)

      const requestedGenre = searchText(explicitGenre)

      const isExcluded = createCandidateExclusion({
        reference,
        excludeIdentities,
      })

      const tracks = []

      for (const record of records.values()) {
        signal?.throwIfAborted()

        if (isExcluded(record.track)) {
          continue
        }

        const catalogScore = candidateScore(record, {
          searchQuery,
          terms,
          requestedGenre,
          preferredGenres,
          acoustic,
        })
        if (catalogScore === null) continue
        tracks.push({ ...localCandidate(record), catalogScore })
      }

      tracks.sort((left, right) => {
        if (acousticScores?.size) {
          const indexed =
            (acousticScores.get(right.id) ?? -2) -
            (acousticScores.get(left.id) ?? -2)
          if (indexed) return indexed
        }
        const audioDifference = Number(right.hasAudio) - Number(left.hasAudio)
        const scoreDifference = right.catalogScore - left.catalogScore

        return acoustic
          ? audioDifference || scoreDifference
          : scoreDifference || audioDifference
      })

      return {
        tracks: tracks.slice(0, limit),
        providers: [LOCAL_TRACKS_STATUS],
        warnings: [],
      }
    },
  }
}
