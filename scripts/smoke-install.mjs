// Run the actual CLI in a fresh profile. Network providers stay disabled for this installation test.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { generateDemo } from '../examples/demo/generate.mjs'
import { probeFile, readFileFragment } from '../src/library/file-audio.mjs'

const exec = promisify(execFile)
const profile = await mkdtemp(join(tmpdir(), 'oboro-fresh-profile-'))
const cli = fileURLToPath(new URL('../tui/src/cli.ts', import.meta.url))
const env = { ...process.env, XDG_CONFIG_HOME: join(profile, 'config'), XDG_CACHE_HOME: join(profile, 'cache'),
  OBORO_PROVIDERS_FILE:'', OBORO_MUSIC_CATALOG: join(profile, 'library', 'catalog.json') }
async function run(...args) {
  const { stdout } = await exec('bun', [cli, ...args, '--json'], { env, cwd: profile, timeout: 60000 })
  return JSON.parse(stdout)
}
try {
  const directory = join(profile, 'library')
  await generateDemo(directory)
  await run('configure', '--listenbrainz', 'off', '--model', 'metadata')
  const found = await run('search', 'ambient')
  assert.ok(found.results.length > 0)
  const track = found.results[0].id
  await run('rate', found.searchId, track, 'like')
  assert.ok((await run('likes')).some(row => row.trackId === track))
  assert.ok((await run('replay', found.searchId)).results.length > 0)
  assert.ok((await run('library', 'tide')).some(row => row.id === 'demo:tide'))
  const previousCli = process.argv.indexOf('--previous-cli')
  if (previousCli !== -1) {
    const entrypoint = resolve(process.argv[previousCli + 1])
    const { stdout } = await exec('bun', [entrypoint, 'search', 'ambient', '--json'], {env, cwd:profile, timeout:60000})
    assert.ok(JSON.parse(stdout).results.some(row => row.id === track))
    assert.ok((await run('likes')).some(row => row.trackId === track))
    console.log('Prior CLI reopened the catalog. Returning to this release preserved the rating.')
  }
  if (process.argv.includes('--audio')) {
    const path = join(directory, 'tide.wav')
    assert.equal((await probeFile(path)).duration, 12)
    const fragment = await readFileFragment(path, {startSeconds: 3, endSeconds: 6})
    assert.equal(fragment.length, 3 * 48000 * 2 + 44)
  }
  console.log('Clean profile passed demo search, FTS library lookup, saved rating, restart and replay' +
    (process.argv.includes('--audio') ? ', plus seekable ffprobe and FFmpeg decoding.' : '.'))
} finally {
  await rm(profile, { recursive: true, force: true })
}
