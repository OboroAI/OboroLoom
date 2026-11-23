import { api, el, task } from './ui.js'
import { waveform } from './wave.js'

import { historyFields, preferenceFields } from './constants/search.js'

function readPreferences() {
  const preferences = {}
  for (const key of preferenceFields) {
    const value = el(key).value.trim()
    if (value) preferences[key] = value
  }
  if (el('instrumental').checked && el('model').value)
    preferences.vocals = 'instrumental'
  return preferences
}

function restorePreferences(request) {
  for (const key of historyFields) el(key).checked = Boolean(request[key])
  for (const key of preferenceFields)
    el(key).value = request.preferences?.[key] || ''
  el('instrumental').checked = request.preferences?.vocals === 'instrumental'
}

export function searchForm(player, setup) {
  const wave = waveform()
  const form = el('discovery')
  let selected = []
  let libraryVersion = 0

  const isReference = () => form.elements.mode.value === 'track'
  function refresh() {
    el('reference').hidden = !isReference()
    el('description').hidden = isReference()
    el('instrumental').disabled = !el('model').value
    el('hideLibrary').disabled = !el('online').checked
  }

  function editor(initial) {
    el('editor').hidden = !el('fragment').checked
    return wave.load(el('track').value, initial)
  }

  async function loadTracks(id, fragment) {
    const version = ++libraryVersion
    const data = await api(
      '/library?q=' + encodeURIComponent(el('library-search').value),
    )
    if (version !== libraryVersion) return
    if (id && !data.some(track => track.id === id)) {
      const [track] = await api('/library?id=' + encodeURIComponent(id))
      if (track) data.push(track)
    }
    if (version !== libraryVersion) return
    selected = data
    el('track').replaceChildren(
      ...data.map(
        track => new Option(track.artist + ' · ' + track.title, track.id),
      ),
    )
    if (id) el('track').value = id
    await editor(fragment)
  }

  function referenceInput(model) {
    const referenceId = el('track').value
    if (!referenceId) throw Error('Выберите запись из библиотеки.')
    if (!el('fragment').checked) return { referenceId }
    if (!model) throw Error('Для анализа отрывка выберите аудиомодель.')
    return { referenceId, fragment: wave.range() }
  }

  function input() {
    const preferences = readPreferences()
    const model = el('model').value || undefined
    const online = el('online').checked
    const request = {
      depth: el('depth').value,
      model,
      preferences,
      diversity: el('diversity').value,
      online,
      hideSeen: el('hideSeen').checked,
      hideKnown: el('hideKnown').checked,
      hideLibrary: online && el('hideLibrary').checked,
    }
    if (isReference()) return { ...request, ...referenceInput(model) }
    const text = el('query').value.trim()
    if (!text && !Object.keys(preferences).length)
      throw Error('Введите описание музыки.')
    return { ...request, text }
  }

  async function restore(request) {
    ++libraryVersion
    form.elements.mode.value = request.referenceId ? 'track' : 'text'
    el('query').value = request.text || request.catalogQuery || ''
    el('model').value = request.model === 'metadata' ? '' : request.model || ''
    el('depth').value = request.depth || 'balanced'
    el('diversity').value = request.diversity || 'balanced'
    restorePreferences(request)
    el('fragment').checked = Boolean(request.fragment)
    refresh()
    if (request.referenceId)
      await loadTracks(request.referenceId, request.fragment)
    else await editor()
  }

  el('fragment').onchange = el('track').onchange = task(() => editor())
  el('library-search').oninput = task(() => loadTracks())
  form.onchange = task(async event => {
    refresh()
    if (event.target.name === 'mode' && isReference() && !selected.length)
      await loadTracks()
  })
  el('audition').onclick = task(() => {
    const track = selected.find(item => item.id === el('track').value)
    if (!track) throw Error('Выберите запись из библиотеки.')
    return player.audition(track, wave.range())
  })
  if (!setup.audio) {
    for (const option of el('model').options)
      if (option.value) option.disabled = true
  }

  return { input, restore }
}
