import { normalizedName } from '../src/text.mjs'

const mean = values => values.length ? values.reduce((sum, item) => sum + item, 0) / values.length : null
const dcg = grades => grades.reduce((sum, value, index) => sum + (2 ** value - 1) / Math.log2(index + 2), 0)
const ratio = (numerator, denominator) => denominator ? numerator / denominator : null
const name = value => normalizedName(value?.name || value)

function diversity(tracks) {
  const artists = tracks.map(track => name(track.artist))
  const albums = tracks.map(track => {
    const artist = name(track.albumArtist || track.artist), album = name(track.album)
    return album && artist ? JSON.stringify([artist, album]) : null
  })
  const covered = albums.filter(Boolean)
  return {
    artistDiversity: artists.every(Boolean) ? ratio(new Set(artists).size, tracks.length) : null,
    albumDiversity: albums.every(Boolean) ? ratio(new Set(albums).size, tracks.length) : null,
    albumMetadataCoverage: ratio(covered.length, tracks.length),
  }
}

function relevance(pool, judgment, tracks, k, threshold) {
  const missing = reason => ({ precision: null, recall: null, ndcg: null, relevanceReason: reason })
  if (!judgment?.grades || !Object.keys(judgment.grades).length) return missing('missing_human_judgments')
  if (!judgment.complete || pool.some(id => !Object.hasOwn(judgment.grades, id))) return missing('incomplete_judgment_pool')
  if (tracks.some(t => !pool.includes(t.id))) return missing('unjudged_retrieved_recordings')
  const grades = pool.map(id => judgment.grades[id])
  const top = tracks.map(t => judgment.grades[t.id])
  const ideal = dcg(grades.toSorted((a, b) => b - a).slice(0, k))
  const found = top.filter(n => n >= threshold).length
  return { precision: found / k, recall: ratio(found, grades.filter(n => n >= threshold).length),
    ndcg: ratio(dcg(top), ideal), relevanceReason: ideal ? null : 'no_relevant_judgments' }
}

function scoreQuery({ id, candidateIds }, run, judgments, measurements, k, relevantGrade) {
  const judgment = judgments?.[id]
  const grades = judgment?.grades || {}
  if (!Object.values(grades).every(value => Number.isInteger(value) && value >= 0 && value <= 3)) throw new Error('Expected relevance grades 0–3')
  const pool = candidateIds || Object.keys(grades)
  const ranking = run[id]
  if (ranking === undefined) return { id, relevanceReason: 'missing_ranking' }
  if (new Set(ranking.map(t => t.id)).size !== ranking.length) throw new Error('Rankings require unique recording IDs')
  const tracks = ranking.slice(0, k)
  const audio = tracks.map(t => t.analyzed ?? ({ audio: true, catalog: false })[t.matchType])
  const timing = measurements?.[id] || { elapsedMs: null, modelCalls: null }
  return { id, ...relevance(pool, judgment, tracks, k, relevantGrade), ...diversity(tracks), resultCoverage: tracks.length / k,
    judgmentCoverage: ratio(tracks.filter(t => Object.hasOwn(grades, t.id)).length, tracks.length),
    audioCoverage: audio.every(a => typeof a === 'boolean') ? ratio(audio.filter(Boolean).length, tracks.length) : null,
    elapsedMs: timing.elapsedMs,
    modelCalls: timing.modelCalls }
}

export function evaluateDiscovery(data, { ks = [5, 10], relevantGrade = 1 } = {}) {
  if (data.version !== 1 || !Array.isArray(data.queries) || !data.queries.length || !Object.keys(data.runs || {}).length ||
      !ks.every(k => Number.isInteger(k) && k > 0) || ![1, 2, 3].includes(relevantGrade)) throw new Error('Invalid evaluation dataset')
  const queries = data.queries.map(query => typeof query === 'string' ? { id: query } : query)
  if (new Set(queries.map(q => q.id)).size !== queries.length) throw new Error('Duplicate evaluation query')
  const runs = {}
  for (const [runId, run] of Object.entries(data.runs)) {
    const at = {}
    for (const k of ks) {
      at[k] = queries.map(query => scoreQuery(query, run, data.judgments, data.measurements?.[runId], k, relevantGrade))
    }
    runs[runId] = { queryCoverage: queries.filter(q => Object.hasOwn(run, q.id)).length / queries.length, at }
  }
  return { version: 1, runs, comparisons: compareRuns(runs, ks) }
}

function compareRuns(runs, ks) {
  const comparisons = []
  const [baseline, ...rest] = Object.keys(runs)
  for (const candidate of rest) for (const k of ks) {
    const metrics = {}
    for (const key of ['precision','recall','ndcg','judgmentCoverage','audioCoverage','artistDiversity','albumDiversity',
      'albumMetadataCoverage','resultCoverage','elapsedMs','modelCalls']) {
      const pairs = runs[baseline].at[k].map((row, i) => [row, runs[candidate].at[k][i]])
        .filter(([a, b]) => Number.isFinite(a[key]) && Number.isFinite(b[key]))
      const before = mean(pairs.map(([a]) => a[key])), after = mean(pairs.map(([, b]) => b[key]))
      metrics[key] = { before, after, delta: pairs.length ? after - before : null, queryIds: pairs.map(([a]) => a.id) }
    }
    comparisons.push({ baseline, candidate, k, metrics })
  }
  return comparisons
}
