import { el, api, post, storage, button, task, tell } from './ui.js'
import { libraryPane } from './library.js'
import { listenSettings } from './scrobble.js'
import { createPlayer } from './player.js'
import { enableDevices } from './devices.js'
import { recordings } from './recordings.js'
import { discovery } from './search.js'
import { savedSearches } from './saved-searches.js'

function bindDiagnostics(setup) {
  el('model-check').disabled = !setup.audio
  el('model-check').onclick = task(async () => {
    const { models } = await api('/models')
    const state = Object.entries(models).map(
      ([id, spec]) =>
        id +
        ' · ' +
        (!spec.enabled ? 'отключена' : spec.cached ? 'в кэше' : 'нужны веса'),
    )
    el('model-state').textContent = state.join(' / ')
    for (const option of el('model').options) {
      const spec = models[option.value === 'hybrid' ? 'mert' : option.value]
      if (spec) option.disabled = !spec.enabled
    }
  })
  for (const provider of setup.providers.filter(provider => provider.enabled)) {
    el('providers').append(
      button('Проверить ' + provider.name, async () => {
        const result = await post('/providers/check', { provider: provider.id })
        tell(result.message || String(result.status || 'Готово'))
      }),
    )
  }
}
function selectTab(name) {
  for (const tab of ['search', 'library', 'likes', 'history'])
    el(tab).hidden = tab !== name
  for (const control of document.querySelectorAll('[data-tab]')) {
    if (control.dataset.tab === name)
      control.setAttribute('aria-current', 'page')
    else control.removeAttribute('aria-current')
  }
}

async function main() {
  const setup = await api('/setup')
  const store = storage(setup.owner)
  const player = createPlayer(store, setup)
  if (setup.devices) enableDevices(player)
  let version = 0
  const row = recordings({
    player,
    changed: () => !el('likes').hidden && tab('likes'),
  })

  const search = discovery({ player, row, setup, store })
  const saved = savedSearches({ row, open: openSaved })
  const library = libraryPane({
    row,
    setup,
    reference: track =>
      openSaved(
        { referenceId: track.id, model: el('model').value },
        false,
        false,
      ),
  })

  async function tab(name) {
    const token = ++version
    selectTab(name)
    if (name === 'library') await library()
    if (name === 'likes' || name === 'history')
      await saved(name, () => token === version)
  }

  async function openSaved(request, replay, showSettings = true) {
    const token = ++version
    selectTab('search')
    await search.restore(request)
    if (token !== version) return
    if (replay)
      return search.start({
        ...request,
        model: request.model === 'metadata' ? undefined : request.model,
        text: request.text || request.catalogQuery,
      })
    if (showSettings) el('settings').open = true
  }
  for (const control of document.querySelectorAll('[data-tab]'))
    control.onclick = task(() => tab(control.dataset.tab))
  bindDiagnostics(setup)
  await Promise.all([listenSettings(setup), search.init()])
}
main().catch(error => tell(error.message))
