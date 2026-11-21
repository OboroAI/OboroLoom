import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import { createDeviceBridge } from '../web/public/devices.js'
import { attachDevices } from '../web/server/devices.mjs'

async function until(predicate) {
  for (let i = 0; i < 300; i++) {
    const value = predicate()
    if (value) return value
    await delay(10)
  }
  assert.fail('Device event timed out')
}

function player(track) {
  const state = {
    queue: [track],
    index: 0,
    current: track,
    playing: false,
    position: 0,
    volume: 0.75,
    source: 'local',
  }
  let rejectPlay = false
  return {
    snapshot: () => structuredClone(state),
    setRejectPlay(value) {
      rejectPlay = value
    },
    async command({ name, ...args }) {
      if (name === 'playTracks') {
        if (rejectPlay) throw Error('Autoplay denied')
        state.queue = args.tracks
        state.index = args.index
        state.current = state.queue[state.index]
        state.position = args.position
        state.playing = args.playing
      } else if (name === 'play') state.playing = true
      else if (name === 'pause') state.playing = false
      else if (name === 'seek') state.position = args.position
      else if (name === 'volume') state.volume = args.volume
      else throw Error('Unknown command')
    },
  }
}

test('two independent clients control the selected browser, preserve the queue on rejected transfer, and reconnect within one owner', async t => {
  const server = createServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const detach = attachDevices(server, {
    origin: () => origin,
    authenticate: req => req.headers['x-test-owner'],
  })
  const clients = []
  function connect(owner, name) {
    const p = player({
      id: name,
      title: 'Track ' + name,
      artist: 'Artist',
      duration: 90,
      url: 'https://example.invalid/private',
    })
    let socket
    const bridge = createDeviceBridge({
      open: () => {
        socket = new WebSocket(origin.replace('http:', 'ws:') + '/api/playback/ws', {
          headers: { Origin: origin, 'X-Test-Owner': owner },
        })
        return socket
      },
      player: p,
      name,
      retryMs: 25,
      reportMs: 50,
    })
    clients.push(bridge)
    return { p, bridge, interrupt: () => socket.terminate() }
  }
  t.after(async () => {
    for (const bridge of clients) bridge.close()
    detach()
    await new Promise(resolve => server.close(resolve))
  })
  const first = connect('alice', 'laptop')
  const second = connect('alice', 'speakers')
  const other = connect('bob', 'phone')
  const id = await until(() => first.bridge.devices().find(d => d.name === 'speakers')?.id)
  assert.deepEqual(other.bridge.devices(), [])
  first.bridge.select(id)
  await until(() => first.bridge.target()?.current?.id === 'speakers')

  await first.bridge.command({ name: 'play' })
  await first.bridge.command({ name: 'seek', position: 17 })
  assert.equal(second.p.snapshot().position, 17)
  assert.equal(first.p.snapshot().position, 0)
  assert.ok(first.bridge.target().playing)

  await first.p.command({ name: 'play' })
  second.p.setRejectPlay(true)
  await assert.rejects(first.bridge.transfer(), /Команда/)
  assert.equal(first.p.snapshot().playing, true)
  assert.equal(second.p.snapshot().current.id, 'speakers')

  second.p.setRejectPlay(false)
  await first.bridge.transfer()
  assert.equal(first.p.snapshot().playing, false)
  assert.equal(second.p.snapshot().current.id, 'laptop')
  assert.equal(second.p.snapshot().current.url, undefined)

  second.interrupt()
  await until(() => !first.bridge.available())
  await assert.rejects(first.bridge.command({ name: 'volume', volume: 0.2 }), /недоступно/)
  await until(() => first.bridge.available())
  assert.equal(first.bridge.selected(), id)
  await first.bridge.command({ name: 'volume', volume: 0.2 })
  assert.equal(second.p.snapshot().volume, 0.2)

  other.bridge.select(id)
  await assert.rejects(other.bridge.command({ name: 'pause' }), /недоступно/)
  assert.equal(second.p.snapshot().playing, true)
})

test('owner boundary rejects a targeted command even when a sender already knows another room’s device ID', async t => {
  const server = createServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const detach = attachDevices(server, {
    origin: () => origin,
    authenticate: req => req.headers['x-test-owner'],
  })
  const sockets = []
  function client(owner) {
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/api/playback/ws', {
      headers: { Origin: origin, 'X-Test-Owner': owner },
    })
    sockets.push(ws)
    const messages = []
    ws.on('message', raw => messages.push(JSON.parse(raw)))
    ws.on('open', () => ws.send(JSON.stringify({ v: 1, t: 'register', name: owner })))
    return { ws, messages }
  }
  t.after(async () => {
    for (const ws of sockets) ws.terminate()
    detach()
    await new Promise(resolve => server.close(resolve))
  })
  const alice = client('alice'),
    bob = client('bob')
  const id = await until(() => alice.messages.find(m => m.t === 'hello')?.deviceId)
  await until(() => bob.messages.find(m => m.t === 'snapshot'))
  bob.ws.send(JSON.stringify({ v: 1, t: 'cmd', to: id, commandId: 'request-1', args: { name: 'play' } }))
  const ack = await until(() => bob.messages.find(m => m.t === 'ack'))
  assert.equal(ack.ok, false)
  assert.equal(ack.error, 'device_unavailable')
  assert.ok(!alice.messages.some(m => m.t === 'cmd'))
})
