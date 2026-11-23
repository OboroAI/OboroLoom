import { spawn } from "node:child_process"
import { open } from "node:fs/promises"
import { AUDIO_FORMATS } from "../../src/constants/audio.mjs"
import type { LocalAudioFile, Track } from "./types/core"

export async function audition(
  track: Track,
  source: LocalAudioFile | Uint8Array | null,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  if (!source) return openCatalogLink(track.url, signal)

  const ffplay = process.env.OBORO_FFPLAY || "ffplay"
  const args = [
    "-nodisp",
    "-autoexit",
    "-loglevel",
    "error",
    "-format_whitelist",
    AUDIO_FORMATS,
  ]
  if (source instanceof Uint8Array) {
    await run(
      ffplay,
      [...args, "-protocol_whitelist", "pipe", "-i", "pipe:0"],
      signal,
      source,
    )
  } else {
    const file = await open(source.path, "r")
    try {
      if (!(await file.stat()).isFile())
        throw new Error("Local audio must be a regular file.")
      await run(
        ffplay,
        [...args, "-protocol_whitelist", "fd,pipe", "-i", "fd:"],
        signal,
        file.fd,
      )
    } finally {
      await file.close()
    }
  }

  return "Playback finished."
}

async function openCatalogLink(
  address: string | undefined,
  signal: AbortSignal,
) {
  if (!address || !/^https?:\/\//i.test(address))
    throw new Error("No playable audio or catalog link for this track.")
  const url = new URL(address)
  if (process.platform === "win32") {
    await run("rundll32", ["url.dll,FileProtocolHandler", url.href], signal)
  } else {
    await run(
      process.platform === "darwin" ? "open" : "xdg-open",
      [url.href],
      signal,
    )
  }

  return "Opened catalog link."
}

function run(
  command: string,
  args: string[],
  signal: AbortSignal,
  input?: Uint8Array | number,
) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, {
      signal,
      stdio: [typeof input === "number" ? input : "pipe", "ignore", "ignore"],
    })
    child.once("error", reject)
    child.once("close", (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              "Playback failed. Check ffplay or the system URL handler.",
            ),
          ),
    )
    child.stdin?.on("error", () => {})
    if (typeof input !== "number") child.stdin?.end(input)
  })
}
