// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import { failure } from './errors.js'

export function createSpotifyLogin({
  windowObject,
  post,
  status,
  connect,
  report,
  assertAlive,
}) {
  let loginTask, cancelLogin, popupWindow
  let popupOwner = 0
  const closePopup = (popup, owner) => {
    if (
      !popup ||
      popup.closed ||
      (popup === popupWindow && popupOwner !== owner)
    )
      return
    popup.close()
    if (popupWindow === popup) popupWindow = null
  }

  const openPopup = (owner = 0) => {
    if (popupWindow && !popupWindow.closed) {
      popupOwner = owner
      popupWindow.focus?.()
      return popupWindow
    }
    const popup = windowObject.open(
      'about:blank',
      'oboro-spotify-auth',
      'popup,width=520,height=720',
    )
    if (!popup)
      throw failure(
        'popup_blocked',
        'Разрешите всплывающее окно Spotify и нажмите Play ещё раз.',
      )
    popupWindow = popup
    popupOwner = owner
    return popup
  }

  const loginWithPopup = popup => {
    if (loginTask) return loginTask
    if (!popup)
      return Promise.reject(
        failure(
          'gesture_required',
          'Нажмите Play ещё раз, чтобы подключить Spotify.',
        ),
      )
    const task = new Promise((resolve, reject) => {
      let settled = false
      const cleanup = () => {
        clearInterval(closedTimer)
        clearTimeout(timeout)
        windowObject.removeEventListener('message', message)
        cancelLogin = null
        popup.close()
        if (popupWindow === popup) popupWindow = null
      }
      const done = error => {
        if (settled) return
        settled = true
        cleanup()
        if (error) reject(error)
        else resolve()
      }
      const message = event => {
        if (
          event.origin !== windowObject.location.origin ||
          event.source !== popup ||
          event.data?.type !== 'oboro-spotify-auth'
        )
          return
        done(
          event.data.success === true
            ? null
            : failure(
                'login_failed',
                event.data.error || 'Не удалось подключить Spotify.',
              ),
        )
      }
      const closedTimer = setInterval(() => {
        if (popup.closed)
          done(failure('login_cancelled', 'Подключение Spotify отменено.'))
      }, 500)
      const timeout = setTimeout(
        () =>
          done(
            failure(
              'login_timeout',
              'Время подключения Spotify истекло. Повторите попытку.',
            ),
          ),
        180000,
      )
      cancelLogin = () =>
        done(failure('cancelled', 'Подключение Spotify отменено.'))
      windowObject.addEventListener('message', message)
      post('authorize')
        .then(({ authorizeUrl }) => {
          if (settled) return
          const url = new URL(authorizeUrl)
          if (
            url.protocol !== 'https:' ||
            url.hostname !== 'accounts.spotify.com' ||
            url.pathname !== '/authorize' ||
            url.username ||
            url.password
          )
            throw failure(
              'invalid_authorize_url',
              'Сервер вернул некорректный адрес входа Spotify.',
            )
          popup.location.replace(url.href)
        })
        .catch(done)
    }).then(async () => {
      const account = await status()
      if (!account.connected)
        throw failure(
          'login_failed',
          'Spotify не подтвердил подключение. Повторите вход.',
        )
      await connect()
      return { started: false, requiresGesture: true, reason: 'login_complete' }
    })
    loginTask = task
    task
      .finally(() => {
        if (loginTask === task) loginTask = null
      })
      .catch(() => {})
    return task
  }

  const login = () => {
    try {
      assertAlive()
      if (loginTask) return loginTask
      return loginWithPopup(openPopup()).catch(error => {
        throw report(error)
      })
    } catch (error) {
      return Promise.reject(report(error))
    }
  }

  return {
    openPopup,
    closePopup,
    loginWithPopup,
    login,
    pending: () => loginTask,
    cancel() {
      cancelLogin?.()
      closePopup(popupWindow, popupOwner)
    },
  }
}
