import { request as httpRequest } from 'node:http'
import { Readable } from 'node:stream'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { startWeb } from '../web/server.mjs'
import { generateDemo } from '../examples/demo/generate.mjs'
import { createJobs } from '../web/server/jobs.mjs'

test('web search binds jobs, history, range streaming and waveforms to each library owner', async t => {
  const stateDirectory = await mkdtemp(join(tmpdir(), 'oboro-web-'))
  const catalog = await generateDemo(join(stateDirectory, 'music'))
  const other = join(stateDirectory, 'other.json')
  await writeFile(other, '[]')
  const password = 'offline-test-password'
  const web = await startWeb({
    stateDirectory,
    users: { one: { catalog, password }, two: { catalog: other, password } },
    port: 0,
    publicOrigin: 'https://music.example',
    audio: false,
  })
  t.after(async () => {
    await web.close()
    await rm(stateDirectory, { recursive: true, force: true })
  })
  const call = (owner, path, method = 'GET', value, extra = {}) =>
    new Promise((resolve, reject) => {
      const headers = {
        Host: 'music.example',
        Origin: 'https://music.example',
        'Content-Type': 'application/json',
        ...extra,
      }
      if (owner)
        headers.Authorization =
          'Basic ' + Buffer.from(owner + ':' + password).toString('base64')
      const req = httpRequest(
        { hostname: '127.0.0.1', port: web.port, path, method, headers },
        res => {
          resolve(
            new Response(Readable.toWeb(res), {
              status: res.statusCode,
              headers: res.headers,
            }),
          )
        },
      )
      req.once('error', reject)
      req.end(value && JSON.stringify(value))
    })
  assert.equal((await call(null, '/api/library')).status, 401)
  assert.equal(
    (
      await call('one', '/api/library', 'GET', undefined, {
        Origin: 'https://other.example',
      })
    ).status,
    403,
  )
  const started = await call('one', '/api/jobs', 'POST', { text: 'ambient' })
  assert.equal(started.status, 202)
  const { id } = await started.json()
  let result
  for (let i = 0; i < 50; i++) {
    result = await (await call('one', '/api/jobs/' + id)).json()
    if (result.state !== 'running') break
    await new Promise(r => setTimeout(r, 10))
  }
  assert.equal(result.state, 'complete')
  assert.equal(result.result.results.length, 2)
  assert.equal((await call('two', '/api/jobs/' + id)).status, 404)
  assert.equal((await call('two', '/api/jobs/' + id, 'DELETE')).status, 404)
  assert.equal((await (await call('two', '/api/history')).json()).length, 0)
  assert.equal((await call('two', '/api/stream?id=demo:tide')).status, 404)
  assert.equal((await call('two', '/api/wave?id=demo:tide')).status, 404)
  const stream = await call(
    'one',
    '/api/stream?id=demo:tide',
    'GET',
    undefined,
    { Range: 'bytes=0-3' },
  )
  assert.equal(stream.status, 206)
  assert.equal(Buffer.from(await stream.arrayBuffer()).toString(), 'RIFF')
  const waveform = await (await call('one', '/api/wave?id=demo:tide')).json()
  assert.ok(waveform.peaks.length > 100)
  assert.equal(
    (await call('one', '/api/stream?id=demo:tide&start=0&end=15')).status,
    400,
  )
  const fragment = await call('one', '/api/stream?id=demo:tide&start=1&end=3')
  assert.equal(fragment.status, 200)
  assert.equal(fragment.headers.get('content-type'), 'audio/wav')
  assert.ok(
    (await fragment.arrayBuffer()).byteLength <
      (await readFile(join(stateDirectory, 'music/tide.wav'))).length,
  )
  await call('one', '/api/rate', 'POST', {
    searchId: id,
    trackId: 'demo:tide',
    rating: 'like',
  })
  assert.equal(
    (await (await call('one', '/api/likes')).json())[0].track.title,
    'Tide',
  )
  assert.deepEqual(await (await call('two', '/api/likes')).json(), [])
})
test('an active job can be replaced after cancellation and rejects stale completion', async () => {
  const jobs = createJobs()
  let unblock
  const pause = new Promise(ok => {
    unblock = ok
  })
  const first = jobs.start('owner', () => pause)
  assert.throws(() => jobs.start('owner', () => {}), /running/)
  jobs.cancel('owner', first.id)
  const next = jobs.start('owner', async () => ({ results: ['new'] }))
  unblock({ results: ['old'] })
  await new Promise(ok => setImmediate(ok))
  assert.equal(jobs.status('owner', first.id).state, 'cancelled')
  assert.deepEqual(jobs.status('owner', next.id).result.results, ['new'])
  jobs.close()
})
