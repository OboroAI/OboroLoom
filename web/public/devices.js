import { button, el, task, tell } from './ui.js'
import {
  COMMAND_TIMEOUT,
  DEVICE_PROTOCOL,
  playbackCommand,
  playbackState,
} from './remote-controls.js'

export function createDeviceBridge({
  open,
  player,
  onChange = () => {},
  name = 'Browser',
  key = crypto.randomUUID(),
  retryMs = 1000,
  reportMs = 2000,
}) {
  const pending = new Map()
  const states = new Map()
  let devices = [],
    own,
    selected,
    ws,
    beat,
    retry,
    attempts = 0,
    closed = false
  let lastName,
    operations = Promise.resolve()
  const online = () => ws?.readyState === 1
  const send = (socket, msg) => {
    if (socket?.readyState !== 1) throw Error('Устройство отключилось.')
    socket.send(JSON.stringify({ v: DEVICE_PROTOCOL, ...msg }))
  }

  const target = () =>
    selected && (states.get(selected) ?? playbackState({ queue: [] }))
  const available = () =>
    online() && devices.some(device => device.id === selected)
  function report(socket) {
    if (socket !== ws || !online()) return
    try {
      send(socket, { t: 'state', state: playbackState(player.snapshot()) })
    } catch (error) {
      onChange(error.message)
    }
  }

  function request(to, args) {
    if (!online() || !devices.some(d => d.id === to))
      return Promise.reject(Error('Устройство сейчас недоступно.'))
    const data = playbackCommand(args)
    return new Promise((resolve, reject) => {
      const commandId = crypto.randomUUID()
      const timer = setTimeout(() => {
        pending.delete(commandId)
        reject(Error('Устройство не ответило.'))
      }, COMMAND_TIMEOUT + 1000)
      pending.set(commandId, { resolve, reject, timer })
      try {
        send(ws, { t: 'cmd', to, commandId, args: data })
      } catch (error) {
        clearTimeout(timer)
        pending.delete(commandId)
        reject(error)
      }
    })
  }

  async function apply(socket, msg) {
    if (socket !== ws || !online()) return
    let ok = true
    try {
      await player.command(playbackCommand(msg.args))
    } catch {
      ok = false
    }
    if (socket !== ws || !online()) return
    report(socket)
    send(socket, { t: 'ack', commandId: msg.commandId, to: msg.from, ok })
  }

  function updateDevices(msg) {
    devices = msg.devices
    for (const [id, state] of Object.entries(msg.states || {}))
      states.set(id, state)
    const connected = new Set(devices.map(device => device.id))
    for (const id of states.keys())
      if (id !== selected && !connected.has(id)) states.delete(id)
    onChange()
  }

  function acknowledge(msg) {
    const command = pending.get(msg.commandId)
    if (!command) return
    pending.delete(msg.commandId)
    clearTimeout(command.timer)
    if (msg.ok) command.resolve()
    else command.reject(Error('Команда не выполнена на выбранном устройстве.'))
  }

  function message(socket, msg) {
    if (msg.v !== DEVICE_PROTOCOL) return
    switch (msg.t) {
      case 'hello':
        own = msg.deviceId
        return report(socket)
      case 'snapshot':
      case 'devices':
        return updateDevices(msg)
      case 'state':
        states.set(msg.deviceId, msg.state)
        if (selected === msg.deviceId) onChange()
        return
      case 'cmd':
        operations = operations.then(() => apply(socket, msg)).catch(() => {})
        return
      case 'ack':
        return acknowledge(msg)
    }
  }

  function connect() {
    if (closed) return
    const socket = (ws = open())
    socket.onopen = () => {
      attempts = 0
      send(socket, { t: 'register', name, key })
      beat = setInterval(() => report(socket), reportMs)
    }
    socket.onmessage = event => {
      if (socket === ws) message(socket, JSON.parse(event.data))
    }
    socket.onclose = () => {
      if (socket !== ws) return
      clearInterval(beat)
      devices = []
      for (const p of pending.values()) {
        clearTimeout(p.timer)
        p.reject(Error('Устройство отключилось.'))
      }
      pending.clear()
      onChange()
      if (!closed)
        retry = setTimeout(connect, Math.min(15000, retryMs * 2 ** attempts++))
    }
  }

  const bridge = {
    target,
    available,
    devices: () => devices.filter(d => d.id !== own),
    selected: () => selected,
    selectedName: () => devices.find(d => d.id === selected)?.name || lastName,
    select(id) {
      selected = id || undefined
      lastName = devices.find(d => d.id === selected)?.name
      if (online()) send(ws, { t: 'snapshot' })
      onChange()
    },
    command: args =>
      selected ? request(selected, args) : player.command(args),
    async transfer() {
      if (!selected) return
      const state = player.snapshot()
      if (!state.queue.length) throw Error('Локальная очередь пуста.')
      if (state.source !== 'local')
        throw Error('Сначала завершите предпрослушивание.')
      const dest = selected
      await request(dest, {
        name: 'playTracks',
        tracks: state.queue,
        index: state.index,
        position: state.position,
        playing: state.playing,
      })
      await player.command({ name: 'pause' })
    },
    close() {
      closed = true
      clearTimeout(retry)
      clearInterval(beat)
      ws?.close()
    },
  }
  connect()
  return bridge
}

export function enableDevices(player) {
  const select = el('devices')
  const transfer = button('Передать очередь', async () => {
    await bridge.transfer()
    tell('Очередь передана.')
  })
  select.after(transfer)
  select.hidden = false
  transfer.hidden = true
  let bridge
  let deviceKey
  function redraw(error) {
    if (!bridge) return
    if (error) tell(error)
    const options = bridge.devices().map(d => new Option(d.name, d.id))
    const id = bridge.selected()
    if (id && !bridge.available())
      options.push(new Option(bridge.selectedName() + ' · вне сети', id))
    const optionsKey = JSON.stringify(
      options.map(option => [option.value, option.text]),
    )
    if (deviceKey !== optionsKey) {
      select.replaceChildren(new Option('Этот браузер', ''), ...options)
      deviceKey = optionsKey
    }
    select.value = id || ''
    transfer.hidden = !id
    transfer.disabled = !bridge.available()
    player.refresh()
  }
  bridge = createDeviceBridge({
    open: () =>
      new WebSocket(
        location.origin.replace(/^http/, 'ws') + '/api/playback/ws',
      ),
    player,
    onChange: redraw,
    name:
      navigator.platform +
      ' · ' +
      (navigator.userAgent.includes('Firefox')
        ? 'Firefox'
        : navigator.userAgent.includes('Chrome')
          ? 'Chrome'
          : 'Browser'),
  })
  player.setRemote(bridge)
  select.onchange = task(() => bridge.select(select.value))
  window.addEventListener('pagehide', () => bridge.close(), { once: true })
  redraw()
  return bridge
}
