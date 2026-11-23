export const TEMPO_RANGES = {
  slow: [0, 90],
  moderate: [90, 125],
  fast: [125, 250],
}

export const VOCAL_MODELS = ['clap', 'music-clap', 'muq']
export const VOCAL_METHOD = 'music-text-prototype-cosine-margin-v1'

export const ARTIST_CAPS = { close: 4, balanced: 3, explore: 1 }

export const DIVERSITY_SCORE_SCALES = {
  standard: { artistPenalty: 0.015, redundancyScale: 1 },
  fused: { artistPenalty: 0.003, redundancyScale: 0.05 },
}

export const REDUNDANCY_PENALTIES = { balanced: 0.04, explore: 0.18 }
