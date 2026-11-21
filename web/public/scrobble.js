import { el, api, post, task, tell, link, button } from './ui.js'
export async function listenSettings(setup) {
  const wrap = el('scrobbling'),
    status = await api('/listen/accounts')
  const refresh = async () => {
    await listenSettings(setup)
    tell('Настройки скробблинга сохранены.')
  }
  setup.scrobbling = status.listenbrainz.connected || status.lastfm.connected
  wrap.replaceChildren()
  const action = (provider, action, token) =>
    post('/listen/accounts', { provider, action, token })
  if (status.listenbrainz.connected)
    wrap.append(
      button('Отключить скробблинг ListenBrainz', async () => {
        await action('listenbrainz', 'disconnect')
        await refresh()
      }),
    )
  else {
    const input = document.createElement('input')
    input.type = 'password'
    input.placeholder = 'Пользовательский токен ListenBrainz'
    input.autocomplete = 'off'
    input.setAttribute('aria-label', input.placeholder)
    wrap.append(
      input,
      button('Подключить ListenBrainz', async () => {
        await action('listenbrainz', 'connect', input.value)
        input.value = ''
        await refresh()
      }),
    )
  }
  if (status.lastfm.connected)
    wrap.append(
      button('Отключить скробблинг Last.fm', async () => {
        await action('lastfm', 'disconnect')
        await refresh()
      }),
    )
  else if (status.lastfm.configured)
    wrap.append(
      button('Подключить Last.fm', async () => {
        const { authorizeUrl } = await action('lastfm', 'start')
        wrap.append(
          link(authorizeUrl, 'Разрешить доступ в Last.fm'),
          button('Подтвердить вход', async () => {
            await action('lastfm', 'finish')
            await refresh()
          }),
        )
      }),
    )
}
