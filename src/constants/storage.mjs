import { homedir } from 'node:os'
import { join } from 'node:path'

export const defaultEmbeddingCache = () =>
  process.env.OBORO_EMBEDDING_CACHE ||
  join(
    process.env.XDG_CACHE_HOME || join(homedir(), '.cache'),
    'oboro-loom',
    'embeddings-v1',
  )
export const EMBEDDING_CACHE_BYTES = 256 * 1024 * 1024
export const EMBEDDING_ENTRY_BYTES = 4 * 1024 * 1024
export const AUDIO_EXTENSIONS = new Set(
  '.mp3 .flac .m4a .aac .wav .wave .ogg .opus .aif .aiff .ape .wv .wma .mka .webm'.split(
    ' ',
  ),
)
export const INDEX_WINDOW_SECONDS = 10
export const INDEX_WINDOW_COUNT = 6
export const INDEX_SAMPLE_RATE = 48000
