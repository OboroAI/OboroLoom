import { createHash, randomUUID } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'
import { HTTP_LIMITS } from '../constants/server.mjs'
import {
  COMMAND_TIMEOUT,
  DEVICE_PROTOCOL,
  MAX_FRAME_BYTES,
  playbackCommand,
  playbackState,
} from '../public/remote-controls.js'
import { sameOrigin } from './http.mjs'

function send(peer, value) {
  if (peer?.ws.readyState === WebSocket.OPEN)
    peer.ws.send(JSON.stringify({ v: DEVICE_PROTOCOL, ...value }))
}

function devices(room) {
  return [...room.peers.values()].map(({ id, name }) => ({ id, name }))
}

function updateDevices(room) {
  for (const peer of room.peers.values())
    send(peer, { t: 'devices', devices: devices(room) })
}

function snapshot(room, peer) {
  send(peer, {
    t: 'snapshot',
    devices: devices(room),
    states: Object.fromEntries(
      [...room.peers.values()]
        .filter(item => item.state)
        .map(item => [item.id, item.state]),
    ),
  })
}

function finish(peer, commandId, ok, error) {
  const pending = peer.pending.get(commandId)
  if (!pending) return
  clearTimeout(pending.timer)
  peer.pending.delete(commandId)
  send(peer, { t: 'ack', commandId, ok, error })
}

function command(room, peer, message) {
  const { commandId, to } = message
  if (typeof commandId !== 'string' || !commandId || commandId.length > 100)
    return
  const dest = room.peers.get(to)
  if (
    dest === peer ||
    !dest ||
    peer.pending.size >= 32 ||
    peer.pending.has(commandId)
  ) {
    return send(peer, {
      t: 'ack',
      commandId,
      ok: false,
      error: 'device_unavailable',
    })
  }
  let args
  try {
    args = playbackCommand(message.args)
  } catch {
    return send(peer, {
      t: 'ack',
      commandId,
      ok: false,
      error: 'invalid_command',
    })
  }

  const timer = setTimeout(
    () => finish(peer, commandId, false, 'timeout'),
    COMMAND_TIMEOUT,
  )
  timer.unref()
  peer.pending.set(commandId, { dest, timer })
  send(dest, { t: 'cmd', from: peer.id, commandId, args })
}

function register(room, peer, msg) {
  // The registration key stays in this tab and is never sent to other devices.
  // Its derived ID is stable when a broken connection reconnects.
  const key = /^[-a-f0-9]{36}$/i.test(msg.key || '') ? msg.key : randomUUID()
  peer.id = createHash('sha256').update(key).digest('hex').slice(0, 32)
  peer.name = String(msg.name || 'Browser').slice(0, 80)
  const old = room.peers.get(peer.id)
  if (old) old.ws.close(1000, 'Reconnected')
  room.peers.set(peer.id, peer)
  send(peer, { t: 'hello', deviceId: peer.id })
  snapshot(room, peer)
  return updateDevices(room)
}

function acknowledge(room, peer, msg) {
  const from = room.peers.get(msg.to)
  if (from?.pending.get(msg.commandId)?.dest === peer)
    finish(
      from,
      msg.commandId,
      msg.ok === true,
      msg.ok ? undefined : 'playback_failed',
    )
}

function handle(room, peer, msg) {
  if (msg?.v !== DEVICE_PROTOCOL) return
  if (msg.t === 'register' && !peer.id) return register(room, peer, msg)
  if (room.peers.get(peer.id) !== peer) return
  switch (msg.t) {
    case 'snapshot':
      return snapshot(room, peer)
    case 'ping':
      return send(peer, { t: 'pong' })
    case 'cmd':
      return command(room, peer, msg)
    case 'ack': {
      acknowledge(room, peer, msg)
      return
    }
    case 'state':
      try {
        peer.state = playbackState(msg.state)
      } catch {
        return
      }
      for (const target of room.peers.values()) {
        if (peer !== target)
          send(target, { t: 'state', deviceId: peer.id, state: peer.state })
      }
  }
}

function disconnect(room, owner, rooms, peer, registration) {
  clearTimeout(registration)
  for (const value of peer.pending.values()) clearTimeout(value.timer)
  if (room.peers.get(peer.id) === peer) room.peers.delete(peer.id)
  for (const source of room.peers.values()) {
    for (const [id, request] of source.pending)
      if (request.dest === peer)
        finish(source, id, false, 'device_disconnected')
  }
  room.sockets.delete(peer)
  if (!room.sockets.size) rooms.delete(owner)
  else updateDevices(room)
}

export function attachDevices(server, { origin, authenticate }) {
  const hub = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_FRAME_BYTES,
  })

  const rooms = new Map()
  const upgrade = (req, socket, head) => {
    const owner = authenticate(req)
    if (
      !owner ||
      req.url !== '/api/playback/ws' ||
      req.headers.origin !== origin() ||
      !sameOrigin(req, origin())
    )
      return socket.destroy()
    const room = rooms.get(owner) ?? { peers: new Map(), sockets: new Set() }
    if (room.sockets.size >= HTTP_LIMITS.devices) return socket.destroy()
    hub.handleUpgrade(req, socket, head, ws => {
      rooms.set(owner, room)
      const peer = { ws, pending: new Map() }
      room.sockets.add(peer)
      const registration = setTimeout(() => {
        if (!peer.id) ws.terminate()
      }, 10000)
      registration.unref()
      ws.on('message', raw => {
        try {
          handle(room, peer, JSON.parse(raw))
        } catch {
          ws.close(1007, 'Invalid playback message')
        }
      })
      ws.on('error', () => ws.terminate())
      ws.on('close', () => disconnect(room, owner, rooms, peer, registration))
    })
  }
  server.on('upgrade', upgrade)
  return () => {
    server.off('upgrade', upgrade)
    for (const room of rooms.values())
      for (const peer of room.sockets) peer.ws.terminate()
    hub.close()
  }
}
