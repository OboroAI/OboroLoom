// Join recorded runs before scoring. A new result is unjudged until its grade is supplied.
import { readFile } from 'node:fs/promises'
import { evaluateDiscovery } from './metrics.mjs'

const [first, second, judgmentPath] = process.argv.slice(2)
if (!first || !second) throw new Error('Usage: node evaluation/compare.mjs baseline.json current.json [judgments.json]')
const read = async path => JSON.parse(await readFile(path, 'utf8'))
const [a, b] = await Promise.all([read(first), read(second)])
const queryIds = a.queries.map(query => query.id ?? query)
const ids = b.queries.map(query => query.id ?? query)
if (ids.length !== queryIds.length || !queryIds.every(id => ids.includes(id))) throw new Error('Use the same query set for both runs')
const runs = { baseline: a.runs.repeat, current: b.runs.repeat }
const judgments = judgmentPath ? await read(judgmentPath) : {}
const queries = queryIds.map(id => ({ id, candidateIds: [...new Set([
  ...Object.keys(judgments[id]?.grades || {}),
  ...Object.values(runs).flatMap(run => (run[id] || []).map(track => track.id)),
])] }))
console.log(JSON.stringify(evaluateDiscovery({ version: 1, queries, runs, judgments,
  measurements: { baseline: a.measurements.repeat, current: b.measurements.repeat } }), null, 2))
