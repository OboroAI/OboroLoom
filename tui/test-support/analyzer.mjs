#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const manager = process.argv.some(value => value.endsWith('manage_models.py'))
const cache = manager ? process.argv[process.argv.indexOf('--cache') + 1] : process.env.OBORO_MODEL_CACHE
if (manager) {
  const target = process.argv[process.argv.indexOf('--target') + 1]
  mkdirSync(cache, { recursive: true })
  writeFileSync(join(cache, target), '')
  console.log(JSON.stringify({stage:'installed',label:target}))
  process.exit(0)
}
const warmup = process.argv.indexOf('--warmup')
if (warmup !== -1) {
  mkdirSync(cache, { recursive: true })
  writeFileSync(join(cache, process.argv[warmup + 1]), '')
  process.exit(0)
}

function respond(request, audio) {
  if (request.operation === 'health') return { result: { decoderAvailable: true } }

  const { model } = request
  if (!existsSync(join(cache, model))) {
    return { error: { message: 'Test weights are missing' } }
  }

  const embedding = [1, 0]
  const result = { model, modelId: model, revision: 'test', embeddingVersion: 'v1', dimension: 2, embedding }
  if (request.operation === 'audio') {
    result.audioSha256 = createHash('sha256').update(audio).digest('hex')
    const trace = process.env.OBORO_TEST_AUDIO_TRACE
    if (trace) appendFileSync(trace, result.audioSha256 + '\n')
    result.analysis = {
      sourceDurationSeconds: 1,
      analyzedDurationSeconds: 1,
      segments: [{ startSeconds: 0, endSeconds: 1, embedding }],
    }
  }

  return { result }
}

let pending = Buffer.alloc(0)
for await (const chunk of process.stdin) {
  pending = Buffer.concat([pending, chunk])

  while (pending.includes(10)) {
    const newline = pending.indexOf(10)
    const request = JSON.parse(pending.subarray(0, newline))
    const end = newline + 1 + (request.audioBytes ?? 0)
    if (end > pending.length) break

    console.log(JSON.stringify(respond(request, pending.subarray(newline + 1, end))))
    pending = pending.subarray(end)
  }
}
