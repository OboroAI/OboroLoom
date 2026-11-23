import { singleLine } from "../format"
import type { SearchProgress } from "../types/search"

export function print(value: unknown, json?: boolean) {
  if (json || typeof value !== "string")
    console.log(JSON.stringify(value, null, json ? undefined : 2))
  else console.log(singleLine(value))
}

export function required(value: string | undefined, message: string) {
  if (!value) throw new Error(message)
  return value
}

export function logProgress(event: SearchProgress) {
  const count = event.total ? ` · ${event.completed ?? 0}/${event.total}` : ""
  console.error(
    singleLine(`${event.message ?? event.stage ?? "Working"}${count}`),
  )
}
