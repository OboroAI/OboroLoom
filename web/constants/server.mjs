export const JOB_LIMITS = {
  active: 4,
  perOwner: 1,
  retained: 100,
  ttl: 30 * 60_000,
  timeout: 20 * 60_000,
}
export const HTTP_LIMITS = { body: 16_384, devices: 12, mediaTasks: 4 }
export const MIME_TYPES = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm',
  '.aiff': 'audio/aiff',
}

export const CONTENT_POLICY =
  "default-src 'self'; script-src 'self' https://sdk.scdn.co; style-src 'self'; img-src 'self' https: data:; media-src 'self' blob:; connect-src 'self' https://*.spotify.com wss://*.spotify.com https://*.scdn.co; frame-src https://sdk.scdn.co https://widget.deezer.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
