export const MAX_AUDIO_BYTES = 32 * 1024 * 1024
export const FRAGMENT_LIMITS = Object.freeze({
  minSeconds: 1,
  maxSeconds: 120,
  sourceSeconds: 1800,
})
export const AUDIO_FORMATS =
  'wav,mp3,flac,ogg,aac,mov,matroska,webm,aiff,ape,wv,asf'

export const FRAGMENT_SAMPLE_RATE = 32000
export const WAVEFORM_SAMPLE_RATE = 12000
export const WAVEFORM_MAX_PEAKS = 1536
export const DECODE_TIMEOUT_MS = 60000
