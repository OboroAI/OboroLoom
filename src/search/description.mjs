export function composeDescription(
  text = '',
  { genre, mood, tempo, instrument, vocals } = {},
) {
  if (!(genre || mood || tempo || instrument || vocals)) return text.trim()
  return [
    [mood, genre, 'music'].filter(Boolean).join(' '),
    tempo && tempo + ' tempo',
    instrument && 'with ' + instrument,
    vocals && (vocals === 'vocals' ? 'with vocals' : 'instrumental, no vocals'),
    text.trim(),
  ]
    .filter(Boolean)
    .join(', ')
}
