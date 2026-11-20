export async function readResponseText(body, maxBytes, tooLarge) {
  const reader = body.getReader()
  const parts = []
  let size = 0

  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break

      size += value.length
      if (size > maxBytes) throw tooLarge()
      parts.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }

  return Buffer.concat(parts, size).toString()
}
