export const el = id => document.getElementById(id)
export const time = value =>
  Number.isFinite(value)
    ? Math.floor(value / 60) +
      ':' +
      String(Math.floor(value % 60)).padStart(2, '0')
    : '0:00'
export function tell(message) {
  el('notice').textContent = message || ''
}
export function task(action) {
  return (...args) =>
    Promise.resolve()
      .then(() => action(...args))
      .catch(e => tell(e.message))
}
export async function api(path, options = {}) {
  const res = await fetch('/api' + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  })

  const data = await res.json()
  if (!res.ok)
    throw Object.assign(new Error(data.error || res.statusText), {
      status: res.status,
      code: data.error,
    })
  return data
}
export const post = (path, value, method = 'POST') =>
  api(path, { method, body: JSON.stringify(value) })
export function button(text, action) {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = text
  b.onclick = task(action)
  return b
}
export function label(text, tag = 'span') {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}
export function link(url, name) {
  try {
    if (!['https:', 'http:'].includes(new URL(url).protocol)) return
  } catch {
    return
  }

  const a = label(name, 'a')
  a.href = url
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  return a
}
export function storage(owner) {
  const key = name =>
    'oboro.discovery.v1.' + encodeURIComponent(owner) + '.' + name
  return {
    get(name, fallback) {
      try {
        return JSON.parse(localStorage.getItem(key(name))) ?? fallback
      } catch {
        return fallback
      }
    },
    set(name, value) {
      localStorage.setItem(key(name), JSON.stringify(value))
    },
  }
}
