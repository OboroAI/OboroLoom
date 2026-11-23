import { randomUUID } from 'node:crypto'
import { JOB_LIMITS } from '../constants/server.mjs'
import { fail } from './http.mjs'

export function createJobs() {
  const jobs = new Map()
  function prune() {
    for (const [id, job] of jobs)
      if (job.finished && job.finished < Date.now() - JOB_LIMITS.ttl)
        jobs.delete(id)
  }

  function get(owner, id) {
    prune()
    const job = jobs.get(id)
    if (job?.owner !== owner) throw fail(404, 'Search not found')
    return job
  }

  return {
    start(owner, run) {
      prune()
      const active = [...jobs.values()].filter(job => !job.finished)
      if (
        active.length >= JOB_LIMITS.active ||
        active.filter(
          job => job.owner === owner && !job.controller.signal.aborted,
        ).length >= JOB_LIMITS.perOwner
      )
        throw fail(
          429,
          'Another search is running. Cancel it or wait for completion.',
        )
      while (jobs.size >= JOB_LIMITS.retained) {
        const oldest = [...jobs.values()].find(job => job.finished)
        if (!oldest) break
        jobs.delete(oldest.id)
      }
      const id = randomUUID(),
        controller = new AbortController()
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(JOB_LIMITS.timeout),
      ])
      const job = {
        id,
        owner,
        controller,
        state: 'running',
        progress: { stage: 'preparing', message: 'Preparing search' },
      }
      jobs.set(id, job)
      Promise.resolve()
        .then(() =>
          run({
            id,
            signal,
            onProgress: event => {
              job.progress = event
            },
          }),
        )
        .then(result => {
          signal.throwIfAborted()
          Object.assign(job, { state: 'complete', result })
        })
        .catch(error =>
          Object.assign(job, {
            state: signal.aborted ? 'cancelled' : 'error',
            error: error.message,
          }),
        )
        .finally(() => {
          job.finished = Date.now()
        })
      return { id }
    },
    status(owner, id) {
      const { state, progress, result, error } = get(owner, id)
      return { id, state, progress, result, error }
    },
    cancel(owner, id) {
      get(owner, id).controller.abort()
      return { id }
    },
    close() {
      for (const job of jobs.values()) job.controller.abort()
    },
  }
}
