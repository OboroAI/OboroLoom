// Print ranked IDs, inference counts and observed latency for four fixed scenarios.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSearch } from '../src/search.mjs'
import { createLocalTracks } from '../src/local-tracks.mjs'
import { cases, corpus } from './corpus.mjs'

const cacheDirectory = await mkdtemp(join(tmpdir(), 'oboro-eval-'))
try {
  const fixture = corpus()
  const tracks = createLocalTracks(fixture.records)
  tracks.readAudio = track => fixture.audio.get(track.id)
  const catalog = createSearch({ tracks })
  const search = createSearch({ tracks, analyzer: fixture.analyzer, cacheDirectory })
  const output = { version: 1, queries: cases.map(([id]) => id), runs: {}, measurements: {} }
  for (const run of ['cold', 'repeat']) {
    output.runs[run] = {}
    output.measurements[run] = {}
    for (const [id, params] of cases) {
      const calls = fixture.count()
      const started = performance.now()
      const engine = id === 'catalog' ? catalog : search
      const { results } = await engine({ ...params, model: 'fixture' })
      output.measurements[run][id] = { elapsedMs: +(performance.now() - started).toFixed(2), modelCalls: fixture.count() - calls }
      output.runs[run][id] = results.map(({ id, artist, album, matchType }) => ({ id, artist, album, matchType }))
    }
  }
  process.stdout.write(JSON.stringify(output, null, 2) + '\n')
} finally {
  await rm(cacheDirectory, { recursive: true, force: true })
}
