import { el, api, button, label, task, tell, post } from './ui.js'
import { pollJob } from './job-poll.js'

function bindIndex(setup) {
  let id
  const start = el('index-library')
  const cancel = el('cancel-index')
  const status = value => {
    el('index-state').textContent = value
  }
  start.disabled = !setup.audio
  cancel.onclick = task(() => id && api('/jobs/' + id, { method: 'DELETE' }))
  start.onclick = task(async () => {
    const model = el('model').value
    if (!model || model === 'hybrid')
      throw Error('Выберите отдельную аудиомодель в настройках поиска.')
    start.disabled = true
    try {
      const created = await post('/index', { model })
      id = created.id
      cancel.hidden = false
      const job = await pollJob(id, { status, interval: 600 })
      if (job.state !== 'complete') {
        status(job.error || 'Индексация отменена')
        return
      }
      const { indexed, total, failed, warnings } = job.result
      status(`Готово: ${indexed} из ${total}. Ошибок: ${failed}.`)
      if (warnings.length) tell(warnings.join(' · '))
    } finally {
      id = undefined
      cancel.hidden = true
      start.disabled = false
    }
  })
}
export function libraryPane({ row, reference, setup }) {
  let version = 0
  function libraryRow(track, kind) {
    if (kind === 'track') {
      const item = row(track)
      item.append(button('Найти похожее', () => reference(track)))
      return item
    }
    const item = label('', 'article')
    item.className = 'row'
    item.append(
      button(
        [
          track.title,
          track.count,
          track.albumCount == null ? null : 'Альбомов: ' + track.albumCount,
        ]
          .filter(value => value != null)
          .join(' · '),
        () => {
          el('library-kind').value = 'track'
          el('browse-query').value = track.title
          return load()
        },
      ),
    )
    return item
  }

  async function load() {
    const token = ++version
    const kind = el('library-kind').value
    const options = new URLSearchParams({ q: el('browse-query').value, kind })
    const data = await api('/library?' + options)
    if (token !== version) return
    el('browse-results').replaceChildren(
      ...data.map(track => libraryRow(track, kind)),
    )
    if (!data.length)
      el('browse-results').append(label('По этому запросу записей нет.'))
  }
  el('browse-query').oninput = el('library-kind').onchange = task(load)
  bindIndex(setup)
  return load
}
