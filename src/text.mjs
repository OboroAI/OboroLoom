export function foldText(text) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
}

export function normalizedName(value) {
  return foldText(String(value || '')).replace(/[^\p{L}\p{N}]/gu, '')
}
