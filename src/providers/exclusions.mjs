import { identity } from '../ranking.mjs'
import {
  createRecordingIndex,
  groupRecordings,
  recordingExclusionKeys,
} from './recording-identity.mjs'

export function createCandidateExclusion({
  reference,
  excludeIdentities,
} = {}) {
  const excluded = new Set(excludeIdentities)
  const recordings = reference && createRecordingIndex()

  if (recordings) recordings.add(reference)

  return track =>
    (excluded.size > 0 &&
      (excluded.has(identity(track)) ||
        recordingExclusionKeys(track).some(key => excluded.has(key)))) ||
    recordings?.find(track, { metadata: false }) !== undefined
}

export function groupCandidates(tracks, { reference, excludeIdentities } = {}) {
  const referenceEntry = reference && { ...reference }
  const input = referenceEntry ? [...tracks, referenceEntry] : tracks
  const isExcluded = createCandidateExclusion({ excludeIdentities })

  return groupRecordings(input).filter(
    group => !group.includes(referenceEntry) && !group.some(isExcluded),
  )
}
