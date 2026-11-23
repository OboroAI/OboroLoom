import { api, button, el, label } from './ui.js'

export function canReplay(request) {
  if (!request) return false
  if (request.mode === 'track') return Boolean(request.referenceId)
  return Boolean(
    request.text ||
      request.referenceId ||
      request.catalogQuery ||
      Object.values(request.preferences || {}).some(Boolean),
  )
}

export function savedSearches({ row, open }) {
  function addActions(item, request, settingsLabel) {
    if (!canReplay(request)) return
    item.append(
      button(settingsLabel, () => open(request, false)),
      button('Повторить', () => open(request, true)),
    )
  }

  function liked(entry) {
    const item = row(entry.track, entry.searchId, true)
    addActions(item, entry.request, 'Параметры поиска')
    return item
  }

  function recent(entry) {
    const item = label('', 'article')
    item.className = 'row'
    const credit = label('', 'div')
    credit.className = 'credit'
    const request = entry.request || {}
    credit.append(
      label(
        request.text || request.referenceId || request.catalogQuery || 'Поиск',
        'strong',
      ),
      label(
        new Date(entry.createdAt).toLocaleString() +
          ' · ' +
          entry.results.length +
          ' записей',
        'small',
      ),
    )
    item.append(credit)
    addActions(item, request, 'Параметры')
    return item
  }

  return async (name, isCurrent) => {
    const likes = name === 'likes'
    const data = await api(likes ? '/likes' : '/history')
    if (!isCurrent()) return
    const display = el(likes ? 'saved' : 'recent')
    display.replaceChildren(...data.map(likes ? liked : recent))
    if (!data.length)
      display.append(
        label(
          likes
            ? 'Здесь появятся записи, которым вы поставите «Нравится».'
            : 'История появится после первого поиска.',
        ),
      )
  }
}
