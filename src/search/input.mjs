import { isAudioBytes, validateFragment } from '../audio.mjs'
import { preparedFragment } from '../library/file-audio.mjs'

function validateInput({
  text,
  audio,
  reference,
  fragment,
  catalogQuery,
  analyzer,
}) {
  const hasText = text !== undefined
  const hasAudio = audio !== undefined

  if (hasAudio && !analyzer)
    throw new TypeError('Reference audio requires an analyzer')

  const invalidText =
    hasText &&
    (typeof text !== 'string' || !text.trim() || Array.from(text).length > 1000)
  const invalidAudio = hasAudio && (hasText || !isAudioBytes(audio))
  const missingQuery =
    !hasText && !hasAudio && (analyzer || (!reference && !catalogQuery))
  if (invalidText || invalidAudio || (fragment && !hasAudio) || missingQuery) {
    throw new TypeError(
      'Supply a text description, reference audio with an optional fragment, or a local track ID',
    )
  }

  if (fragment)
    validateFragment(fragment, audio?.[preparedFragment] ?? reference?.duration)
}

async function loadReference(tracks, referenceId, reference, signal) {
  if (
    typeof referenceId !== 'string' ||
    !referenceId ||
    reference ||
    typeof tracks?.get !== 'function'
  ) {
    throw new TypeError('Use referenceId with a local track source')
  }

  const track = await tracks.get(referenceId, { signal })
  if (!track) throw new Error(`Unknown local reference track: ${referenceId}`)

  return track
}

export async function resolveInput(input, tracks, analyzer) {
  let { audio, reference } = input
  const { referenceId, text, fragment, signal } = input
  if (referenceId !== undefined) {
    reference = await loadReference(tracks, referenceId, reference, signal)
    if (analyzer && text === undefined && audio === undefined) {
      audio = await tracks.readAudio?.(reference, { signal, fragment })
      if (audio == null)
        throw new Error('The local reference track has no audio')
    }
  }
  validateInput({ ...input, audio, reference, analyzer })
  return { audio, reference }
}

function providerQuery({
  explicitGenre,
  normalizedText,
  text,
  reference,
  fragment,
  legacyWorker,
}) {
  return (
    explicitGenre ||
    normalizedText ||
    (!legacyWorker && text) ||
    (!fragment && reference?.genre) ||
    ''
  )
}

export async function retrieveCandidates({
  providers,
  vectorIndex,
  tracks,
  reference,
  fragment,
  session,
  excludeIdentities,
  catalogQuery,
  preferences,
  text,
  legacyWorker,
  getCandidateAudio,
  hideLibrary,
  budget,
  signal,
}) {
  const { primary, profile } = session
  const index =
    primary && vectorIndex && tracks?.fingerprint
      ? await vectorIndex.scores(tracks, primary, { signal })
      : undefined
  const explicitGenre = catalogQuery || preferences.genre || ''
  signal?.throwIfAborted()
  const found = await providers.search({
    seed: fragment ? undefined : reference,
    reference,
    explicitGenre,
    profile,
    hideLibrary,
    query: providerQuery({
      explicitGenre,
      normalizedText: primary?.normalizedText,
      text,
      reference,
      fragment,
      legacyWorker,
    }),
    acousticScores: index?.scores,
    acoustic: Boolean(primary && getCandidateAudio),
    limit: budget.candidates,
    analysisLimit: budget.analyze,
    excludeIdentities,
    signal,
  })

  return { found, index }
}
