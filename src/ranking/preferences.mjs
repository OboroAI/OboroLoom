import {
  TEMPO_RANGES,
  VOCAL_METHOD,
  VOCAL_MODELS,
} from '../constants/ranking.mjs'

export function preferenceScore(features, preferences = {}) {
  let score = 0
  if (
    Number.isFinite(features?.tempoBpm) &&
    features.tempoConfidence >= 0.35 &&
    preferences.tempo
  ) {
    const [low, high] = TEMPO_RANGES[preferences.tempo] || [0, 300]
    const bpm = features.tempoBpm
    const distance = Math.max(low - bpm, bpm - high, 0)
    score += distance === 0 ? 1 : -Math.min(1, distance / 50)
  }

  if (
    Number.isFinite(features?.vocals?.score) &&
    preferences.vocals === 'vocals'
  ) {
    score += Math.max(-1, Math.min(1, features.vocals.score * 5))
  }

  return score
}

export function hasVocalAssessment(features, model = features?.vocals?.model) {
  const vocals = features?.vocals
  return (
    VOCAL_MODELS.includes(model) &&
    vocals?.model === model &&
    vocals.method === VOCAL_METHOD &&
    vocals.calibrated === false &&
    Number.isFinite(vocals.score)
  )
}

export function matchesInstrumentalFilter(track) {
  // A negative signed margin supports instrumental audio. Zero is undecided.
  return (
    track.matchType === 'audio' &&
    hasVocalAssessment(track.acousticFeatures) &&
    track.acousticFeatures.vocals.score < 0
  )
}
