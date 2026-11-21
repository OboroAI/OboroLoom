import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createSearch } from '../src/search.mjs'
import { checkAnalyzer } from '../src/search/analysis.mjs'

test('an enabled model retries after a previous inference error', async () => {
  const model = { id: 'clap', enabled: true, state: 'error' }
  const analyzer = { health: () => ({ version: 3, decoderAvailable: true, models: { clap: model } }) }
  assert.equal(await checkAnalyzer(analyzer, { model: 'clap', legacyWorker: true, needsDecoder: true }), model)
  await assert.rejects(checkAnalyzer(analyzer, { model: 'muq', legacyWorker: true }), /unavailable/)
})

test('Hybrid embeds identical bytes independently and does not assign a similarity percentage across model spaces', async t => {
  const cacheDirectory = await mkdtemp(join(tmpdir(), 'oboro-modes-'))
  t.after(() => rm(cacheDirectory, { recursive: true, force: true }))
  const calls = [], source = Buffer.from('source'), candidate = Buffer.from('candidate')
  const analyzer = {
    health: () => ({ models: Object.fromEntries(['clap','mert','mert-mixed'].map(id => [id, { id, revision: 'rev', embeddingVersion: 'v1' }])) }),
    embedText() { assert.fail('No text expected') },
    embedAudio(bytes, model) {
      calls.push([bytes.toString(), model])
      const embedding = model === 'clap' ? [1, 0] : [0, 1, 0]
      return { model, modelId: model, revision:'rev', embeddingVersion:'v1', dimension:embedding.length, embedding,
        acousticFeatures: model === 'clap' ? { vocals: { model:'clap', method:'music-text-prototype-cosine-margin-v1', calibrated:false, score:-.1 } } : {},
        audioSha256: createHash('sha256').update(bytes).digest('hex'),
        analysis:{ sourceDurationSeconds:1, analyzedDurationSeconds:1, segments:[{startSeconds:0,durationSeconds:1}] } }
    },
  }
  const search = createSearch({ analyzer, cacheDirectory, profileEnabled:false,
    providers:{search:() => ({ tracks:[{ id:'c', artist:'Artist', title:'Title' }] })}, getCandidateAudio: () => candidate })
  const result = await search({ model:'hybrid', audio:source, preferences:{vocals:'instrumental'} })
  const [track] = result.results
  assert.deepEqual(calls, [['source','clap'],['source','mert'],['candidate','clap'],['candidate','mert']])
  assert.deepEqual(track.similarities, { clap:1,mert:1 })
  assert.equal(track.score,null)
  assert.equal(result.feedbackVectors.get('c').mert.vector.length, 3)
  assert.equal(JSON.parse(JSON.stringify(result)).feedbackVectors, undefined)
  const mert = await search({ model:'mert-mixed', audio:source, preferences:{vocals:'instrumental'} })
  assert.equal(mert.results[0].acousticFeatures.vocals.model, 'clap')
  assert.equal(mert.stats.cacheHits, 1)
  await assert.rejects(search({ model:'hybrid', text:'music' }), /reference/)
})

test('instrumental preference in metadata mode explains availability and keeps library matches', async () => {
  const search = createSearch({ providers:{search:() => ({ tracks:[{ id:'a', artist:'Artist', title:'Title' }] })} })
  const result = await search({ text:'Title', preferences:{vocals:'instrumental'} })
  assert.equal(result.results[0].id, 'a')
  assert.match(result.warnings.join(' '), /requires acoustic analysis/)
})
