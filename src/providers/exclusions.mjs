import { identity } from '../ranking.mjs'
import { createRecordingIndex } from './recording-identity.mjs'

export function createCandidateExclusion({ reference, excludeIdentities } = {}) {
  const excluded = new Set(excludeIdentities)
  const recordings = reference && createRecordingIndex()

  if (recordings) recordings.add(reference)

  return track => (excluded.size > 0 && excluded.has(identity(track))) || recordings?.find(track) !== undefined
}
