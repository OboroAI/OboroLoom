import { el, time, api, task, tell } from './ui.js'
export function seconds(value) {
  const match = /^(?:(\d+):([0-5]\d(?:\.\d+)?)|(\d+(?:\.\d+)?))$/.exec(
    value.trim(),
  )
  if (!match) return NaN
  return match[1] === undefined
    ? Number(match[3])
    : Number(match[1]) * 60 + Number(match[2])
}
export function waveform() {
  const canvas = el('wave')
  let data,
    version = 0,
    drag
  function draw() {
    if (!data || !canvas.clientWidth) return
    const w = (canvas.width = Math.round(
        canvas.clientWidth * devicePixelRatio,
      )),
      h = (canvas.height = Math.round(canvas.clientHeight * devicePixelRatio))
    const ctx = canvas.getContext('2d'),
      start = seconds(el('start').value),
      end = seconds(el('end').value)
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#483958'
    ctx.fillRect(
      (start / data.duration) * w,
      0,
      ((end - start) / data.duration) * w,
      h,
    )
    ctx.fillStyle = '#cdbbff'
    const step = w / data.peaks.length
    data.peaks.forEach((peak, i) => {
      const y = Math.max(1, peak * h * 0.48)
      ctx.fillRect(i * step, h / 2 - y, Math.max(1, step * 0.76), 2 * y)
    })
  }
  function field(which, v, exact = false) {
    el(which).value = String(
      exact ? v : Math.min(data.duration, Math.round(v * 10) / 10),
    )
    el(which + '-range').value = v
    draw()
  }
  function range() {
    const startSeconds = seconds(el('start').value),
      endSeconds = seconds(el('end').value)
    if (
      !data ||
      !Number.isFinite(startSeconds + endSeconds) ||
      startSeconds < 0 ||
      endSeconds > data.duration + 1e-6 ||
      endSeconds - startSeconds < 1 ||
      endSeconds - startSeconds > 120
    )
      throw Error('Укажите отрывок от 1 до 120 секунд в пределах записи.')
    return { startSeconds, endSeconds }
  }
  for (const end of ['start', 'end']) {
    el(end + '-range').oninput = e => {
      if (data) field(end, Number(e.target.value))
    }
    el(end).oninput = () => {
      el(end + '-range').value = seconds(el(end).value)
      draw()
    }
  }
  function target(e) {
    const box = canvas.getBoundingClientRect()
    return Math.min(
      data.duration,
      Math.max(0, ((e.clientX - box.left) / box.width) * data.duration),
    )
  }
  canvas.onpointerdown = e => {
    if (!data) return
    const v = target(e)
    drag =
      Math.abs(v - seconds(el('start').value)) <
      Math.abs(v - seconds(el('end').value))
        ? 'start'
        : 'end'
    canvas.setPointerCapture(e.pointerId)
    field(drag, v)
  }
  canvas.onpointermove = e => {
    if (drag && data) field(drag, target(e))
  }
  canvas.onpointerup = canvas.onpointercancel = () => {
    drag = null
  }
  new ResizeObserver(draw).observe(canvas)
  async function load(id, initial) {
    const token = ++version
    data = null
    drag = null
    el('duration').textContent = ''
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
    if (!id || !el('fragment').checked) return
    try {
      const result = await api('/wave?id=' + encodeURIComponent(id))
      if (token !== version) return
      data = result
      for (const name of ['start', 'end'])
        el(name + '-range').max = result.duration
      field('start', initial?.startSeconds ?? 0, true)
      field(
        'end',
        initial?.endSeconds ??
          Math.min(30, Math.floor(result.duration * 10) / 10),
        true,
      )
      el('duration').textContent = time(result.duration)
    } catch (e) {
      if (token === version) tell(e.message)
    }
  }
  return { load, range }
}
