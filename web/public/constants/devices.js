export const DEVICE_PROTOCOL = 1
export const COMMAND_TIMEOUT = 8000
export const MAX_QUEUE_LENGTH = 256
export const MAX_FRAME_BYTES = 512 * 1024

export const simpleCommands = new Set([
  'play',
  'pause',
  'next',
  'previous',
  'smart',
  'restore',
  'clearQueue',
])
