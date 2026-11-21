import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { test } from 'node:test'
import { wavHeader } from '../src/audio.mjs'
import { createLocalTracks } from '../src/local-tracks.mjs'
import { sourceWindows } from '../src/library/file-audio.mjs'

test('large local files yield bounded representative windows and an exact selection on the original timeline', async t => {
  const root = await mkdtemp(join(tmpdir(), 'large-oboro-'))
  t.after(() => rm(root, {recursive:true,force:true}))
  const duration = 2100, path = join(root, 'long.wav'), size = duration * 48000 * 2
  const file = await open(path,'wx')
  try {
    await file.write(wavHeader(size,48000))
    await file.truncate(size + 44)
  } finally { await file.close() }
  const tracks = createLocalTracks([{ id:'long', artist:'A', title:'Long', duration, file:'long.wav' }], { root })
  const track = tracks.get('long')
  const audio = await tracks.readAudio(track)
  assert.equal(audio.length, 60 * 48000 * 2 + 44)
  assert.equal(audio[sourceWindows].windows.at(-1).startSeconds, 2090)
  assert.equal((await tracks.readAudio(track, { fragment: { startSeconds:2030,endSeconds:2032 } })).length, 2 * 48000 * 2 + 44)
  assert.equal((await tracks.audioFile('long')).size, size + 44)
  await assert.rejects(tracks.readFragment(track, {startSeconds:2098,endSeconds:2101}), /границ/)
})

test('ingests conventional MP3 and FLAC with tagged duration and embedded identifiers', async t => {
  const root = await mkdtemp(join(tmpdir(), 'encoded-oboro-'))
  t.after(() => rm(root, {recursive:true,force:true}))
  const bytes = Buffer.concat([wavHeader(64000,32000), Buffer.alloc(64000)])
  const input = join(root,'source.wav')
  await writeFile(input, bytes)
  for (const [extension, codec] of [['mp3','libmp3lame'], ['flac','flac']]) {
    const args = ['-v','error','-nostdin','-i',input,'-metadata','artist=Vague','-metadata','title=Café',
      '-metadata','ISRC=USABC1200001','-metadata','BPM=90','-c:a',codec,join(root,`example.${extension}`)]
    await promisify(execFile)(process.env.OBORO_FFMPEG || 'ffmpeg', args)
  }
  const {importLibrary} = await import('../src/library/import.mjs')
  const {tracks:entries,warnings} = await importLibrary(root, join(root,'catalog.json'))
  assert.deepEqual(warnings, [])
  const tracks = createLocalTracks(entries, {root})
  for (const row of entries.filter(row => row.artist === 'Vague')) {
    assert.equal(row.isrc,'USABC1200001')
    assert.equal(row.bpm,90)
    const wav = await tracks.readFragment(row,{startSeconds:0,endSeconds:1})
    assert.equal(wav.toString('ascii',0,4),'RIFF')
  }
  assert.equal(tracks.browse({query:'cafe'}).length,2)
})
