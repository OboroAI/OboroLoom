function embeddingError(message) {
  return Object.assign(new Error(message), { status: 502 })
}

export function cosine(a, b) {
  if (
    !Array.isArray(a) ||
    !Array.isArray(b) ||
    !a.length ||
    a.length !== b.length
  ) {
    throw embeddingError('Модель вернула несовместимые эмбеддинги.')
  }

  let dot = 0
  let firstNorm = 0
  let secondNorm = 0
  for (let index = 0; index < a.length; index++) {
    const first = a[index]
    const second = b[index]
    if (!Number.isFinite(first) || !Number.isFinite(second)) {
      throw embeddingError('Модель вернула несовместимые эмбеддинги.')
    }

    dot += first * second
    firstNorm += first ** 2
    secondNorm += second ** 2
  }

  if (!firstNorm || !secondNorm)
    throw embeddingError('Модель вернула пустой вектор.')

  return Math.max(-1, Math.min(1, dot / Math.sqrt(firstNorm * secondNorm)))
}

export function windowSimilarity(query, candidate) {
  const centroid = cosine(
    query.embedding || query.values,
    candidate.embedding || candidate.values,
  )

  const queryWindows = query.segmentEmbeddings || []
  const candidateWindows = candidate.segmentEmbeddings || []
  if (!queryWindows.length || !candidateWindows.length) return centroid

  // A second matching window reduces the effect of isolated similarities.
  const coverage = candidateWindows.map(segment => {
    const best = queryWindows
      .map(window => cosine(window.embedding, segment.embedding))
      .sort((first, second) => second - first)
      .slice(0, 2)
    return best.reduce((sum, value) => sum + value, 0) / best.length
  })

  return (
    0.65 * centroid +
    (0.35 * coverage.reduce((sum, value) => sum + value, 0)) / coverage.length
  )
}

export function sharedSimilarity(first, second, keys) {
  let total = 0
  let count = 0
  for (const key of keys) {
    const a = first[key]
    const b = second[key]
    if (!a?.version || a.version !== b?.version || !a.values || !b.values)
      continue

    try {
      total += cosine(a.values, b.values)
      count++
    } catch {
      // Historical vectors can be incompatible or damaged.
    }
  }

  return count ? total / count : null
}
