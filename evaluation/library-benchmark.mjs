// Time repeatable Library search after opening a synthetic catalog.
import { createLocalTracks } from '../src/local-tracks.mjs'

const count = 20000
const records = Array.from({ length: count }, (_, i) => ({
  id: String(i), title: 'Song ' + i, artist: 'Artist ' + (i % 2000), album: 'Album ' + (i % 500),
}))
const tracks = createLocalTracks(records)
const queries = ['song 12388', 'artist 345', '1238', 'album 480', 'missing']
const started = performance.now()
const first = queries.map(query => tracks.browse({ query, limit: 10 }).map(track => track.id))
const opened = performance.now()
for (let i = 0; i < 10; i++) tracks.browse({ query: queries[i % queries.length], limit: 10 })
console.log(JSON.stringify({ count, firstSetMs: Math.round(opened - started), meanMs: (performance.now() - opened) / 10,
  topIds: first.map(ids => ids[0] ?? null) }))
