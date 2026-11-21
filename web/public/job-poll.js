import { api } from './ui.js'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function readJob(id, signal) {
  const timeout = AbortSignal.timeout(12000)
  return api('/jobs/' + encodeURIComponent(id), {
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  })
}

export async function pollJob(id, { signal, status, interval = 450 }) {
  let failures = 0
  while (!signal?.aborted) {
    let job
    try {
      job = await readJob(id, signal)
      failures = 0
    } catch (error) {
      if (signal?.aborted) return
      if (Math.floor(error.status / 100) === 4) throw error
      status('Восстанавливаем соединение…')
      failures++
      await sleep(Math.min(5000, 500 * failures))
      continue
    }
    if (signal?.aborted) return
    status(job.progress?.message || '')
    if (job.state !== 'running') return job
    await sleep(interval)
  }
}
