import { api, button, label, link, tell } from './ui.js'

export function addLink(container, url, title) {
  const anchor = link(url, title)
  if (anchor) container.append(anchor)
}
function deezerWidget(url) {
  if (!url || new URL(url).origin !== 'https://widget.deezer.com') return
  const frame = document.createElement('iframe')
  frame.src = url
  frame.title = 'Deezer'
  return frame
}
function appendRelease(container, release) {
  addLink(container, release.url, release.title)
  if (!release.coverUrl?.startsWith('https://')) return
  const cover = document.createElement('img')
  cover.alt = release.title
  cover.src = release.coverUrl
  container.append(cover)
}

function appendComparison(container, similarities = {}) {
  const scores = Object.entries(similarities).filter(([, score]) =>
    Number.isFinite(score),
  )
  if (scores.length < 2) return
  const models = scores.map(
    ([name, score]) => name.toUpperCase() + ' ' + score.toFixed(3),
  )
  container.append(
    label('Сходство по моделям · ' + models.join(' · '), 'small'),
  )
}

function appendProviderLinks(extra, info, track, player) {
  const spotifyButton = value =>
    button('Играть в Spotify', () => player.spotify(value))
  for (const entry of info.links || []) {
    addLink(extra, entry.url, entry.provider)
    if (entry.provider === 'spotify')
      extra.append(spotifyButton({ ...track, spotifyUrl: entry.url }))
    const frame = deezerWidget(entry.widgetUrl)
    if (frame) extra.append(frame)
  }
  if (info.spotifyUrl || info.spotifyUri) {
    addLink(extra, info.spotifyUrl, 'Spotify')
    extra.append(spotifyButton({ ...track, ...info }))
  }
}

export async function showDetails(container, track, player) {
  const info = await api('/enrich?id=' + encodeURIComponent(track.id))
  const extra = document.createDocumentFragment()
  appendComparison(extra, track.similarities)
  appendProviderLinks(extra, info, track, player)
  for (const artist of info.artists || [])
    addLink(extra, artist.url, artist.name)
  for (const release of info.releases || []) appendRelease(extra, release)
  const related = [...(info.topTracks || []), ...(info.similarArtists || [])]
    .map(item => item.name || item.title)
    .filter(Boolean)
  if (related.length) extra.append(label(related.join(' · ')))
  if (info.attribution) extra.append(label(String(info.attribution), 'small'))
  for (const warning of info.warnings || [])
    extra.append(label(warning, 'small'))
  if (!extra.children.length) tell('Дополнительных сведений нет.')
  container.append(extra)
}
