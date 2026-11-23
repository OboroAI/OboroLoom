import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startBrowserTest } from '../test-support/chromium.mjs'
import { createContext } from '../web/server/context.mjs'

test('player preserves the active recording when editing its queue and ignores stale recommendations', {
  skip: !process.env.OBORO_CHROME,
}, async t => {
  const browser = await startBrowserTest(t, () => ({
    audio: false,
    contextFactory: options =>
      createContext({
        ...options,
        providerConfig: { listenbrainz: false },
      }),
  }))
  const page = await browser.openTab()
  await page.js(`(async () => {
    const { createPlayer } = await import('/player.js');
    window.tracks = await (await fetch('/api/library')).json();
    window.saved = new Map();
    const store = {
      get: (key, fallback) => saved.has(key) ? structuredClone(saved.get(key)) : fallback,
      set: (key, value) => saved.set(key, structuredClone(value)),
    };
    window.player = createPlayer(store, { scrobbling: false });
    await player.command({ name: 'playTracks', tracks: tracks.slice(0, 3), index: 1, playing: false });
    await player.command({ name: 'moveTrack', track: tracks[1], before: tracks[0] });
    await player.command({ name: 'removeTrack', track: tracks[0] });
  })()`)
  assert.deepEqual(
    await page.js(`[
    player.snapshot().current.id === tracks[1].id,
    player.snapshot().index,
    player.snapshot().queue.length,
    player.snapshot().playing,
    saved.get('index'),
  ]`),
    [true, 0, 2, false, 0],
  )

  await page.js(`player.command({ name: 'removeTrack', track: tracks[1] })`)
  assert.equal(
    await page.js('player.snapshot().current.id === tracks[2].id'),
    true,
  )
  assert.equal(
    await page.js(
      "document.querySelector('#playing').textContent === tracks[2].title",
    ),
    true,
  )

  await page.js(`(async () => {
    const originalFetch = window.fetch;
    const pendingQueue = Promise.withResolvers();
    window.fetch = (url, options) => url === '/api/queue'
      ? pendingQueue.promise
      : originalFetch(url, options);
    const extending = player.command({ name: 'smart' });
    await player.command({ name: 'clearQueue' });
    pendingQueue.resolve(new Response(JSON.stringify([{ track: tracks[0], source: 'library' }]), {
      headers: { 'Content-Type': 'application/json' },
    }));
    await extending;
    window.fetch = originalFetch;
  })()`)
  assert.deepEqual(
    await page.js(`[
    player.snapshot().queue.length,
    player.snapshot().current ?? null,
    saved.get('queue').length,
    document.querySelector('#queue').children.length,
  ]`),
    [0, null, 0, 0],
  )
})
