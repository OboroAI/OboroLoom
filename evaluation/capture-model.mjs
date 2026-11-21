// Compare search implementations against the same installed, pinned CLAP runtime and generated catalog.
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { generateDemo } from '../examples/demo/generate.mjs'
import { createLocalAnalyzer } from '../src/local-analyzer.mjs'

const core = process.argv[2] ? pathToFileURL(resolve(process.argv[2]) + '/') : new URL('../src/', import.meta.url)
const { createSearch } = await import(new URL('search.mjs', core))
const { createLocalTracks } = await import(new URL('local-tracks.mjs', core))
const directory = await mkdtemp(join(tmpdir(), 'oboro-model-evaluation-'))
const runtime = createLocalAnalyzer({ stderr: 'pipe' })
const cases = [
  ['catalog', { text: 'ambient' }], ['english', { text: 'slow ambient synthesizer with sustained tones' }],
  ['russian', { text: 'медленный синтезатор без слов' }], ['reference', { referenceId: 'demo:tide' }],
  ['fragment', { referenceId: 'demo:tide', fragment: { startSeconds: 3, endSeconds: 7 } }],
]
try {
  const catalogPath = await generateDemo(directory)
  const tracks = createLocalTracks(JSON.parse(await readFile(catalogPath)), { root: directory })
  let calls = 0
  const analyzer = { health: runtime.health,
    embedAudio(...args) { calls++; return runtime.embedAudio(...args) },
    embedText(...args) { calls++; return runtime.embedText(...args) } }
  const catalog = createSearch({ tracks })
  const search = createSearch({ tracks, analyzer, cacheDirectory: join(directory, 'cache') })
  const output = { version: 1, model: (await runtime.health()).models.clap,
    queries: cases.map(([id]) => id), runs: {}, measurements: {} }
  for (const run of ['cold', 'repeat']) {
    output.runs[run] = {}
    output.measurements[run] = {}
    for (const [id, params] of cases) {
      const before = calls, started = performance.now()
      const result = await (id === 'catalog' ? catalog : search)({ ...params, depth: 'fast' })
      if (result.stats.failedCount) throw new Error(result.warnings.join(' '))
      output.runs[run][id] = result.results.map(({ id, artist, album, matchType }) => ({ id, artist, album, matchType }))
      output.measurements[run][id] = { elapsedMs: +(performance.now() - started).toFixed(2), modelCalls: calls - before }
      console.error(run, id, output.measurements[run][id])
    }
  }
  console.log(JSON.stringify(output, null, 2))
} finally {
  await runtime.close()
  await rm(directory, { recursive: true, force: true })
}
