import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { startWeb } from '../web/server.mjs'
import { generateDemo } from '../examples/demo/generate.mjs'

async function waitFor(fn, describe = () => '') {
  for (let i = 0; i < 100; i++) {
    const value = await fn()
    if (value) return value
    await delay(80)
  }
  assert.fail('Browser timeout: ' + (await describe()))
}

async function openTab(port, origin) {
  const debuggerUrl = 'http://127.0.0.1:' + port
  const page = await (
    await fetch(debuggerUrl + '/json/new?' + encodeURIComponent(origin), {
      method: 'PUT',
    })
  ).json()
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await once(socket, 'open')
  const callbacks = new Map()
  let sequence = 0
  socket.on('message', raw => {
    const message = JSON.parse(raw)
    callbacks.get(message.id)?.(message)
  })
  async function call(method, params = {}) {
    const id = ++sequence
    const finished = new Promise(resolve => callbacks.set(id, resolve))
    socket.send(JSON.stringify({ id, method, params }))
    try {
      return await finished
    } finally {
      callbacks.delete(id)
    }
  }
  async function js(expression) {
    const response = await call('Runtime.evaluate', {
      expression,
      returnByValue: true,
      userGesture: true,
      awaitPromise: true,
    })
    if (response.result?.exceptionDetails)
      throw Error(
        response.result.exceptionDetails.exception?.description ||
          response.result.exceptionDetails.text,
      )
    if (response.error) throw Error(response.error.message)
    return response.result.result.value
  }
  const describe = () =>
    js(
      "JSON.stringify(['playing','toggle','notice','status','clock'].map(k=>document.getElementById(k)?.textContent))",
    )
  const wait = expression => waitFor(() => js(expression), describe)
  await wait(
    "typeof document.querySelector('[data-tab=library]')?.onclick==='function'",
  )
  return {
    js,
    wait,
    close: () => socket.close(),
    focus: () => call('Page.bringToFront'),
  }
}

export async function startBrowserTest(t, configure = () => ({})) {
  const directory = await mkdtemp(join(tmpdir(), 'oboro-browser-'))
  const profile = join(directory, 'profile')
  const tabs = []
  let app
  let chrome
  t.after(async () => {
    for (const tab of tabs) tab.close()
    if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
      const exit = once(chrome, 'exit')
      chrome.kill()
      await Promise.race([exit, delay(1800, undefined, { ref: false })])
    }
    await app?.close()
    await rm(directory, {
      recursive: true,
      force: true,
      maxRetries: 4,
      retryDelay: 100,
    })
  })

  const catalog = await generateDemo(join(directory, 'music'))
  app = await startWeb({
    port: 0,
    catalog,
    stateDirectory: join(directory, 'state'),
    ...(await configure(directory)),
  })
  chrome = spawn(
    process.env.OBORO_CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
      '--remote-debugging-port=0',
      '--user-data-dir=' + profile,
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  await once(chrome, 'spawn')

  const port = await waitFor(
    async () => {
      if (chrome.exitCode !== null)
        throw Error('Chromium exited with status ' + chrome.exitCode)
      try {
        return (
          await readFile(join(profile, 'DevToolsActivePort'), 'utf8')
        ).split('\n')[0]
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    },
    () => 'DevToolsActivePort',
  )
  return {
    directory,
    async openTab() {
      const tab = await openTab(port, app.origin)
      tabs.push(tab)
      return tab
    },
  }
}
