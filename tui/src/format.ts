import type { Track } from "./types/core"
import type { TrackDisplay } from "./types/tui"
import { byteUnits } from "./constants/format"

export function formatBytes(value: number, decimals = 1) {
  const unit = Math.min(
    byteUnits.length - 1,
    Math.floor(Math.log(Math.max(1, value)) / Math.log(1024)),
  )

  return `${(value / 1024 ** unit).toFixed(unit === 0 ? 0 : decimals)} ${byteUnits[unit]}`
}

// Keep terminal output on a single line and remove embedded control sequences.
export function singleLine(value: string): string {
  return Bun.stripANSI(value)
    .replace(/[\p{Cc}\u2028\u2029]+/gu, " ")
    .trim()
}

export function errorMessage(error: unknown): string {
  return singleLine(errorText(error))
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function duration(seconds?: number) {
  if (seconds === undefined) return "—"

  const value = Math.floor(seconds)
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`
}

export function countLabel(
  count: number,
  singular: string,
  plural = `${singular}s`,
) {
  return `${count} ${count === 1 ? singular : plural}`
}

export function matchCount(count: number) {
  return countLabel(count, "match", "matches")
}

export function trackDisplay(track: Track): TrackDisplay {
  return {
    title: singleLine(track.title),
    artist: singleLine(track.artist),
    album: track.album ? `Album  ${singleLine(track.album)}` : undefined,
    genre: track.genre ? `Genre  ${singleLine(track.genre)}` : undefined,
    duration:
      track.duration === undefined
        ? undefined
        : `Time   ${duration(track.duration)}`,
  }
}
