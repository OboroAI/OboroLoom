import { fileURLToPath } from 'node:url'

export const LOCAL_ANALYZER_SCRIPT = fileURLToPath(
  new URL('../../worker/local.py', import.meta.url),
)

export const HEALTH_TIMEOUT_MS = 3500
export const ANALYZER_DIAGNOSTICS_LIMIT = 2048
export const EMBEDDING_TIMEOUT_MS = 900000

export const WORKER_PORT = 8765
export const WORKER_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
export const WORKER_BUSY_RETRIES = 60
export const WORKER_BUSY_DELAY_MS = 2000
