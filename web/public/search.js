import { api, el, post, task, tell } from './ui.js'
import { pollJob } from './job-poll.js'
import { searchForm } from './search-form.js'

function clearResults() {
  el('results').replaceChildren()
  delete el('matches').dataset.searchId
  el('matches').hidden = true
  el('info').hidden = true
}
function renderResults({ id, request, result, row, player }) {
  el('matches').dataset.searchId = id
  el('results').replaceChildren(...result.results.map(track => row(track, id)))
  el('matches').hidden = !result.results.length
  player.similar(result.results.map(track => track.id))
  el('info').hidden = false
  el('query-info').textContent = JSON.stringify(
    {
      request,
      modelText: result.query?.normalizedText,
      providers: result.providers?.map(p => p.name ?? p.id),
      stats: result.stats,
    },
    null,
    2,
  )
  el('status').textContent = [
    'Найдено записей: ' + result.results.length,
    ...result.warnings,
  ].join(' · ')
}

export function discovery({ store, player, row, setup }) {
  const form = searchForm(player, setup)
  let activeId = store.get('active', null)
  let generation = 0
  let watching
  let launch = Promise.resolve()

  function active(id) {
    activeId = id
    store.set('active', id)
    el('cancel').hidden = !id
    el('reset').disabled = Boolean(id)
  }

  async function watch(id, request, token) {
    const signal = (watching = new AbortController()).signal
    try {
      const job = await pollJob(id, {
        signal,
        status: text => {
          el('status').textContent = text
        },
      })
      if (signal.aborted || token !== generation) return
      if (job.state === 'complete')
        renderResults({ id, request, result: job.result, row, player })
      else el('status').textContent = job.error || 'Поиск отменён'
    } catch (error) {
      if (!signal.aborted) {
        el('status').textContent = error.message
        tell(error.message)
      }
    } finally {
      if (token === generation) active(null)
    }
  }

  async function cancel(id) {
    try {
      await api('/jobs/' + encodeURIComponent(id), { method: 'DELETE' })
    } catch (error) {
      if (error.status !== 404) throw error
    }
  }

  function start(request) {
    const token = ++generation
    watching?.abort()
    clearResults()
    el('status').textContent = 'Готовим поиск…'
    launch = launch
      .catch(() => {})
      .then(async () => {
        if (token !== generation) return
        if (activeId) await cancel(activeId)
        if (token !== generation) return
        active(null)
        const { id } = await post('/jobs', request)
        if (token !== generation) return cancel(id)
        store.set('request', request)
        active(id)
        void watch(id, request, token)
      })
    return launch.catch(error => {
      if (token !== generation) return
      el('status').textContent = error.message
      if (activeId) void watch(activeId, store.get('request', {}), token)
      throw error
    })
  }

  el('discovery').onsubmit = event => {
    event.preventDefault()
    task(() => start(form.input()))()
  }
  el('cancel').onclick = task(() => activeId && cancel(activeId))
  el('reset').onclick = task(async () => {
    if (activeId) return
    ++generation
    watching?.abort()
    clearResults()
    el('status').textContent = ''
    store.set('request', {})
    await form.restore({})
  })

  async function init() {
    const token = generation
    const request = store.get('request', {})
    if (activeId) {
      active(activeId)
      void watch(activeId, request, token)
    }
    await form.restore(request)
  }

  return { init, restore: form.restore, start }
}
