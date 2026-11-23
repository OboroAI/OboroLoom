import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPlayerQueue } from '../web/public/player-queue.js'

function fixture(saved = {}) {
  const values = structuredClone(saved)
  const store = {
    get: (key, fallback) => values[key] ?? fallback,
    set: (key, value) => {
      values[key] = structuredClone(value)
    },
  }

  return { queue: createPlayerQueue(store), values }
}

test('restoring the queue does not select or start a saved track', () => {
  const tracks = [{ id: 'a' }, { id: 'b' }]
  const { queue } = fixture({ queue: tracks, index: 1, position: 24 })

  assert.deepEqual(queue.tracks(), tracks)
  assert.equal(queue.index(), 1)
  assert.equal(queue.current(), undefined)
  assert.deepEqual(queue.select(1), tracks[1])
  assert.equal(queue.select(4), undefined)
  assert.equal(queue.current().id, 'b')
})

test('reordering and removing other rows follow the playing recording', () => {
  const tracks = ['a', 'b', 'c'].map(id => ({ id }))
  const { queue, values } = fixture({ queue: tracks })
  queue.select(1)

  assert.equal(queue.move(tracks[1], tracks[0]), true)
  assert.deepEqual(
    queue.tracks().map(track => track.id),
    ['b', 'a', 'c'],
  )
  assert.equal(queue.index(), 0)
  assert.equal(queue.move(tracks[1]), true)
  assert.equal(queue.index(), 2)
  assert.equal(queue.remove(tracks[0]), 0)
  assert.equal(queue.index(), 1)
  assert.equal(queue.current().id, 'b')

  queue.persist(42)
  assert.deepEqual(values, {
    queue: [{ id: 'c' }, { id: 'b' }],
    index: 1,
    position: 42,
  })
})

test('removing the playing row leaves replacement to the audio owner', () => {
  const { queue } = fixture({ queue: [{ id: 'a' }, { id: 'b' }] })
  const playing = queue.select(0)

  assert.equal(queue.remove(playing), 0)
  assert.equal(queue.current(), playing)
  assert.equal(queue.index(), 0)
  assert.equal(queue.select(0).id, 'b')

  queue.clear()
  assert.deepEqual(queue.tracks(), [])
  assert.equal(queue.index(), 0)
  assert.equal(queue.current(), undefined)
})

test('including an existing track preserves queue order and current playback', () => {
  const { queue } = fixture({ queue: [{ id: 'a' }, { id: 'b' }] })
  queue.select(1)

  assert.equal(queue.include({ id: 'a' }), 0)
  assert.equal(queue.include({ id: 'c' }), 2)
  assert.equal(queue.move({ id: 'missing' }), false)
  assert.equal(queue.move({ id: 'a' }, { id: 'a' }), false)
  assert.equal(queue.remove({ id: 'missing' }), -1)
  assert.deepEqual(
    queue.tracks().map(track => track.id),
    ['a', 'b', 'c'],
  )
  assert.equal(queue.current().id, 'b')
})
