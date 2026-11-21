import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startBrowserTest } from '../test-support/chromium.mjs'
import { createContext } from '../web/server/context.mjs'

test('Chromium transfers demo audio, routes remote transport and restores the local queue after rapid auditions', {
  skip: !process.env.OBORO_CHROME,
}, async t => {
  const browser = await startBrowserTest(t, () => ({
    audio: false,
    devices: true,
    contextFactory: options => createContext({ ...options, providerConfig: { listenbrainz: false } }),
  }))
  const a = await browser.openTab()
  const b = await browser.openTab()
  await a.focus()
  await a.wait("document.querySelector('#devices').options.length===2")
  await a.js(
    "document.querySelector('#query').value='ambient';document.querySelector('#discovery').requestSubmit()",
  )
  await a.wait("[...document.querySelectorAll('#results button')].some(b=>b.textContent==='Слушать')")
  await a.js("[...document.querySelectorAll('#results button')].find(b=>b.textContent==='Слушать').click()")
  await a.wait("document.querySelector('#toggle').textContent==='Пауза'")
  const title = await a.js("document.querySelector('#playing').textContent")
  await b.focus()
  await a.js(
    "const d=document.querySelector('#devices');d.selectedIndex=1;d.dispatchEvent(new Event('change'))",
  )
  const transfer = "[...document.querySelectorAll('.queue-actions button')].find(b=>b.textContent==='Передать очередь')"
  await a.wait(`!${transfer}.hidden && !${transfer}.disabled`)
  await a.js(`${transfer}.click()`)
  await b.wait("document.querySelector('#toggle').textContent==='Пауза'")
  assert.equal(await b.js("document.querySelector('#playing').textContent"), title)
  // Playback can start on the receiver before the controller receives its state and acknowledgement.
  await a.wait("document.querySelector('#notice').textContent==='Очередь передана.'")
  await a.wait("!document.querySelector('#toggle').disabled && document.querySelector('#toggle').textContent==='Пауза'")
  await a.js("document.querySelector('#toggle').click()")
  await b.wait("document.querySelector('#toggle').textContent==='Играть'")
  await a.js(
    "const range=document.querySelector('#position');range.value=3;range.dispatchEvent(new Event('change'))",
  )
  await b.wait("document.querySelector('#clock').value==='0:03'")
  await a.focus()
  await a.js("d.selectedIndex=0;d.dispatchEvent(new Event('change'))")
  await a.wait("document.querySelector('#toggle').textContent==='Играть'")
  await a.js(
    "const preview=[...document.querySelectorAll('#results button')].filter(b=>b.textContent==='Превью');preview[0].click();preview[1].click();preview[0].click()",
  )
  await a.wait(
    "!document.querySelector('#stop-preview').hidden && document.querySelector('#toggle').textContent==='Пауза'",
  )
  await a.js("document.querySelector('#stop-preview').click()")
  await a.wait(
    "document.querySelector('#stop-preview').hidden && document.querySelector('#toggle').textContent==='Играть'",
  )
  assert.equal(await a.js("document.querySelector('#playing').textContent"), title)
})
