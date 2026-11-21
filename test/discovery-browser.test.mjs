import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { chmod, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { makeFragment } from '../src/audio.mjs'
import { startBrowserTest } from '../test-support/chromium.mjs'

async function useTestAnalyzer(directory) {
  const python = join(directory, 'analyzer.mjs')
  await copyFile(
    new URL('../tui/test-support/analyzer.mjs', import.meta.url),
    python,
  )
  await chmod(python, 0o700)
  const modelCache = join(directory, 'weights')
  await mkdir(modelCache)
  await writeFile(join(modelCache, 'clap'), '')
  const providerFile = join(directory, 'providers.json')
  await writeFile(providerFile, JSON.stringify({ listenbrainz: false }))
  return {
    providerFile,
    analyzerOptions: {
      python,
      modelCache,
      env: {
        ...process.env,
        OBORO_TEST_AUDIO_TRACE: join(directory, 'audio-inputs'),
      },
    },
  }
}

function field(tab, selector, value, event = 'input') {
  return tab.js(`{
    const input = document.querySelector(${JSON.stringify(selector)})
    input.value = ${JSON.stringify(value)}
    input.dispatchEvent(new Event(${JSON.stringify(event)}, { bubbles: true }))
  }`)
}

function button(tab, selector, text) {
  return tab.js(
    `[...document.querySelectorAll(${JSON.stringify(selector)})].find(b => b.textContent === ${JSON.stringify(text)}).click()`,
  )
}

test('Chromium searches a selected library fragment, likes a result and replays the saved request', {
  skip: !process.env.OBORO_CHROME,
}, async t => {
  const { directory, openTab } = await startBrowserTest(t, useTestAnalyzer)
  const tab = await openTab()
  await tab.js("document.querySelector('[data-tab=library]').click()")
  await field(tab, '#browse-query', 'Tide')
  await tab.wait(
    "document.querySelectorAll('#browse-results article').length===1 && document.querySelector('#browse-results strong').textContent==='Tide'",
  )
  await button(tab, '#browse-results button', 'Найти похожее')
  await tab.wait(
    "!document.querySelector('#reference').hidden && document.querySelector('#track').value==='demo:tide'",
  )

  await tab.js("document.querySelector('#settings summary').click()")
  await field(tab, '#model', 'clap', 'change')
  await field(tab, '#depth', 'fast', 'change')
  await tab.js("document.querySelector('#fragment').click()")
  await tab.wait("document.querySelector('#duration').textContent==='0:12'")
  await field(tab, '#start', '0:02')
  await field(tab, '#end', '0:06')
  await tab.js("document.querySelector('#submit').click()")
  const resultId = await tab.wait(
    "document.querySelector('#matches').dataset.searchId",
  )
  const details = await tab.js(
    "JSON.parse(document.querySelector('#query-info').textContent)",
  )
  const interval = { startSeconds: 2, endSeconds: 6 }
  assert.deepEqual(details.request.fragment, interval)
  assert.equal(details.request.referenceId, 'demo:tide')
  assert.equal(details.request.model, 'clap')
  assert.equal(details.request.depth, 'fast')
  const titles = await tab.js(
    "[...document.querySelectorAll('#results strong')].map(item=>item.textContent)",
  )
  assert.deepEqual(titles.toSorted(), ['Inlet', 'Relay'])
  assert.match(
    await tab.js("document.querySelector('#results').textContent"),
    /Аудиосходство/,
  )

  const track = await readFile(join(directory, 'music', 'tide.wav'))
  const fragment = await makeFragment(track, interval)
  const firstAudio = (await readFile(join(directory, 'audio-inputs'), 'utf8'))
    .trim()
    .split('\n')[0]
  assert.equal(firstAudio, createHash('sha256').update(fragment).digest('hex'))

  await tab.js("document.querySelector('#results [data-rating=like]').click()")
  await tab.wait(
    "document.querySelector('#results [data-rating=like]').disabled",
  )
  const reopened = await openTab()
  await reopened.js("document.querySelector('[data-tab=likes]').click()")
  assert.equal(
    await reopened.wait("document.querySelector('#saved strong')?.textContent"),
    titles[0],
  )
  await reopened.js("document.querySelector('[data-tab=history]').click()")
  await reopened.wait(
    "document.querySelector('#recent strong')?.textContent==='demo:tide'",
  )
  await button(reopened, '#recent button', 'Повторить')
  const replayId = await reopened.wait(
    "document.querySelector('#matches').dataset.searchId",
  )
  assert.notEqual(replayId, resultId)
  const replay = await reopened.js(
    "JSON.parse(document.querySelector('#query-info').textContent)",
  )
  assert.deepEqual(replay.request, details.request)
  assert.equal(await reopened.js("document.querySelector('#start').value"), '2')
  assert.equal(await reopened.js("document.querySelector('#end').value"), '6')
  await reopened.js("document.querySelector('[data-tab=history]').click()")
  await reopened.wait("document.querySelectorAll('#recent article').length===2")
})
