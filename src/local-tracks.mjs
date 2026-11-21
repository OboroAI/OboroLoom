import { open } from "node:fs/promises";
import { resolve } from "node:path";
import { MAX_AUDIO_BYTES } from "./constants/audio.mjs";
import { CATALOG_LIMIT, LOCAL_TRACKS_STATUS } from "./constants/catalog.mjs";
import { createCandidateExclusion } from "./providers/exclusions.mjs";
import { createRecordingIndex, groupRecordings } from "./providers/recording-identity.mjs";
import { foldText } from "./text.mjs";

const words = (value) =>
  foldText(String(value ?? "")).match(/[\p{L}\p{N}]+/gu) ?? [];
const searchText = (value) => words(value).join(" ");

function scoreCatalogTrack(
  { genres, searchable },
  { terms, requestedGenre, preferredGenres, acoustic },
) {
  const matchedTermCount = terms.filter((term) =>
    searchable.includes(term),
  ).length;

  const matchesRequestedGenre =
    requestedGenre !== "" && genres.includes(requestedGenre);

  const matchesText = terms.length === 0 || matchedTermCount > 0;
  const matchesMetadata = requestedGenre ? matchesRequestedGenre : matchesText;

  if (!acoustic && !matchesMetadata) {
    return null;
  }

  const matchesPreferredGenre = preferredGenres.some((genre) =>
    genres.includes(genre),
  );

  return (
    matchedTermCount +
    Number(matchesRequestedGenre) +
    Number(matchesPreferredGenre)
  );
}

async function readTrackFile(path, signal) {
  const file = await open(path, "r");

  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > MAX_AUDIO_BYTES) {
      throw new Error("Local audio must be a regular file of 1 byte to 32 MiB");
    }

    const bytes = Buffer.allocUnsafe(stat.size);
    let offset = 0;

    while (offset < bytes.length) {
      signal?.throwIfAborted();
      const { bytesRead } = await file.read(
        bytes,
        offset,
        bytes.length - offset,
        offset,
      );

      if (!bytesRead) throw new Error("Local audio file changed while reading");
      offset += bytesRead;
    }

    signal?.throwIfAborted();

    return bytes;
  } finally {
    await file.close();
  }
}

function localCandidate(record) {
  return {
    ...record.track,
    candidateSources: [LOCAL_TRACKS_STATUS.id],
    hasAudio: record.file !== undefined,
  };
}

function indexRecordings(records) {
  const candidates = Array.from(records.values(), localCandidate);
  const index = createRecordingIndex();

  for (const group of groupRecordings(candidates)) {
    for (const track of group) index.add(track, group);
  }

  return index;
}

export function createLocalTracks(entries, { root = process.cwd() } = {}) {
  const records = new Map();
  let recordings;

  for (const { file, ...track } of entries) {
    const requiredFields = [track.id, track.title, track.artist];

    if (
      !requiredFields.every(
        (value) => typeof value === "string" && value.trim(),
      )
    ) {
      throw new TypeError(
        "Local tracks need a nonempty string id, title and artist",
      );
    }

    if (records.has(track.id)) {
      throw new TypeError(`Duplicate local track id: ${track.id}`);
    }

    if (file !== undefined && (typeof file !== "string" || !file.trim())) {
      throw new TypeError("The local track file must be a nonempty path");
    }

    const metadata = [track.title, track.artist, track.album, track.genre];
    records.set(track.id, {
      track: Object.freeze(track),
      file: file === undefined ? undefined : resolve(root, file),
      genres: searchText(track.genre),
      searchable: searchText(metadata.filter(Boolean).join(" ")),
    });
  }

  return {
    get(id, { signal } = {}) {
      signal?.throwIfAborted();

      return records.get(id)?.track;
    },

    findRecordings(track, { signal } = {}) {
      signal?.throwIfAborted();
      recordings ??= indexRecordings(records);

      return recordings.findAll(track).flat();
    },

    async readAudio(track, { signal } = {}) {
      signal?.throwIfAborted();

      const path = records.get(track.id)?.file;

      return path === undefined ? null : readTrackFile(path, signal);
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
      signal,
    } = {}) {
      const searchQuery = query || seed?.genre || seed?.artist;
      const terms = [...new Set(words(searchQuery))];

      const preferredGenres = (profile ?? [])
        .map(({ genre }) => searchText(genre))
        .filter(Boolean);

      const requestedGenre = searchText(explicitGenre);
      const criteria = { terms, requestedGenre, preferredGenres, acoustic };
      const isExcluded = createCandidateExclusion({ reference, excludeIdentities });

      const tracks = [];

      for (const record of records.values()) {
        signal?.throwIfAborted();

        if (isExcluded(record.track)) {
          continue;
        }

        const catalogScore = scoreCatalogTrack(record, criteria);
        if (catalogScore === null) {
          continue;
        }

        tracks.push({ ...localCandidate(record), catalogScore });
      }

      tracks.sort((left, right) => {
        const audioDifference = Number(right.hasAudio) - Number(left.hasAudio);
        const scoreDifference = right.catalogScore - left.catalogScore;

        return acoustic ? audioDifference || scoreDifference : scoreDifference || audioDifference;
      });

      return {
        tracks: tracks.slice(0, limit),
        providers: [LOCAL_TRACKS_STATUS],
        warnings: [],
      };
    },
  };
}
