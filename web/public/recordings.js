import { button, label, post, tell } from './ui.js'
import { addLink, showDetails } from './recording-details.js'

function credit(track) {
  const element = label('', 'div')
  element.className = 'credit'
  element.append(
    label(track.title, 'strong'),
    label([track.artist, track.album].filter(Boolean).join(' · '), 'small'),
  )
  if (track.matchType) {
    const acoustic = Number.isFinite(track.score)
      ? 'Аудиосходство ' + track.score.toFixed(3)
      : 'Аудиосходство'
    element.append(
      label(
        [
          track.matchType === 'audio' ? acoustic : 'По метаданным',
          ...(track.candidateSources || []),
        ].join(' · '),
        'small',
      ),
    )
  }
  if (track.license)
    element.append(
      label(
        [track.attribution, track.license].filter(Boolean).join(' · '),
        'small',
      ),
    )
  return element
}
function artwork(url) {
  if (typeof url !== 'string' || !url.startsWith('https://')) return
  const image = document.createElement('img')
  image.alt = ''
  image.src = url
  image.loading = 'lazy'
  return image
}
export function canPlayRecording(track) {
  if (track.canPreview !== undefined) return track.canPreview
  if (track.audioSource) return false
  return track.hasAudio ?? Boolean(track.candidateSources?.includes('local'))
}

function playbackActions(item, track, player) {
  if (canPlayRecording(track)) {
    item.append(
      button('Слушать', () => player.play(track)),
      button('Превью', () => player.audition(track)),
    )
  }
  addLink(item, track.url || track.sourceUrl, 'Источник')
  addLink(item, track.licenseUrl, 'Лицензия')
  if (track.spotifyUri || track.spotifyUrl)
    item.append(button('Spotify', () => player.spotify(track)))
}
function ratingActions(item, track, searchId, liked, changed) {
  const selection = { searchId, trackId: track.id }
  if (liked) {
    item.append(
      button('Убрать из избранного', async () => {
        await post('/rate', selection, 'DELETE')
        await changed()
      }),
    )
    return
  }
  for (const [rating, name] of [
    ['like', 'Нравится'],
    ['known', 'Знакомое'],
    ['dislike', 'Скрыть'],
  ]) {
    const action = button(name, async () => {
      await post('/rate', { ...selection, rating })
      tell('Сохранено · ' + track.title)
      for (const other of item.querySelectorAll('[data-rating]'))
        other.disabled = false
      action.disabled = true
    })
    action.dataset.rating = rating
    item.append(action)
  }
}

export function recordings({ player, changed }) {
  return (track, searchId, liked = false) => {
    const item = label('', 'article')
    item.className = 'row'
    const cover = artwork(track.coverUrl || track.artwork)
    if (cover) item.append(cover)
    item.append(credit(track))
    playbackActions(item, track, player)
    const more = button('Сведения', async () => {
      more.disabled = true
      try {
        await showDetails(item, track, player)
      } catch (error) {
        more.disabled = false
        throw error
      }
    })
    item.append(more)
    if (searchId) ratingActions(item, track, searchId, liked, changed)
    return item
  }
}
