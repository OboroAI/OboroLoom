// Wire fields shared by the WebSocket hub and browser. Playback always resolves an ID on the owner’s server.
import { MAX_QUEUE_LENGTH, simpleCommands } from './constants/devices.js'
export {
  COMMAND_TIMEOUT,
  DEVICE_PROTOCOL,
  MAX_FRAME_BYTES,
  MAX_QUEUE_LENGTH,
} from './constants/devices.js'

const text = value => (typeof value === 'string' ? value.slice(0, 400) : '')
const seconds = value => Number.isFinite(value) && value >= 0
const volume = value => Number.isFinite(value) && value >= 0 && value <= 1

function track(value) {
  if (
    !value ||
    typeof value.id !== 'string' ||
    !value.id ||
    value.id.length > 512
  )
    throw Error('Invalid track ID')
  return {
    id: value.id,
    title: text(value.title),
    artist: text(value.artist),
    duration: seconds(value.duration) ? value.duration : 0,
    ...(value.queueReason && { queueReason: text(value.queueReason) }),
  }
}

function tracks(value) {
  if (!Array.isArray(value) || value.length > MAX_QUEUE_LENGTH)
    throw Error('Queue exceeds the device limit')
  return value.map(track)
}

export function playbackState(state) {
  const queue = tracks(state?.queue)
  const index =
    Number.isInteger(state.index) && queue[state.index] ? state.index : 0
  const current = state.current ? track(state.current) : queue[index]
  return {
    queue,
    index,
    current,
    position: seconds(state.position) ? state.position : 0,
    duration: seconds(state.duration) ? state.duration : current?.duration || 0,
    playing: state.playing === true,
    volume: volume(state.volume) ? state.volume : 1,
    source: ['preview', 'spotify'].includes(state.source)
      ? state.source
      : 'local',
  }
}

function transfer(args) {
  const queue = tracks(args.tracks)
  if (!Number.isInteger(args.index) || !queue[args.index])
    throw Error('Invalid queue position')
  return {
    name: args.name,
    tracks: queue,
    index: args.index,
    position: seconds(args.position) ? args.position : 0,
    playing: args.playing !== false,
  }
}
function singleTrack(args) {
  const result = { name: args.name, track: track(args.track) }
  if (args.name !== 'preview' || !args.fragment) return result
  const { startSeconds, endSeconds } = args.fragment
  if (
    !seconds(startSeconds) ||
    !seconds(endSeconds) ||
    endSeconds <= startSeconds
  )
    throw Error('Invalid preview range')
  return { ...result, fragment: { startSeconds, endSeconds } }
}

export function playbackCommand(args) {
  const name = args?.name
  if (simpleCommands.has(name)) return { name }
  if (name === 'volume' && volume(args.volume))
    return { name, volume: args.volume }
  if (name === 'seek' && seconds(args.position))
    return { name, position: args.position }
  if (['playTrack', 'preview', 'removeTrack'].includes(name))
    return singleTrack(args)
  if (name === 'moveTrack')
    return {
      name,
      track: track(args.track),
      before: args.before ? track(args.before) : undefined,
    }
  if (name === 'playTracks') return transfer(args)
  throw Error('Unknown playback command')
}
