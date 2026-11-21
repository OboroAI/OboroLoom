import { test, expect } from "bun:test"
import { chmod, copyFile, open, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { MAX_AUDIO_BYTES, AUDIO_FORMATS } from "../../src/constants/audio.mjs"
import { loadMusicCore } from "../src/core"
import { audition } from "../src/playback"
import { withCleanConfig } from "../test-support/app"

test("play passes a complete large recording to ffplay as a seekable file and streams provider bytes", async () => {
  await withCleanConfig(async directory => {
    const runner = join(directory, "ffplay.mjs")
    await copyFile(new URL("../test-support/player.mjs", import.meta.url), runner)
    await chmod(runner, 0o700)
    const catalog = join(directory, "catalog.json")
    const entry = { id: "long", artist: "Artist", title: "Full recording", file: "long.wav" }
    await writeFile(catalog, JSON.stringify([entry]))
    const size = MAX_AUDIO_BYTES + 4096
    const handle = await open(join(directory, entry.file), "w")
    try {
      await handle.write(Buffer.from("tail"), 0, 4, size - 4)
    } finally {
      await handle.close()
    }

    const core = await loadMusicCore(catalog)
    const previous = process.env.OBORO_FFPLAY
    process.env.OBORO_FFPLAY = runner
    const signal = new AbortController().signal
    const capture = async () => JSON.parse(await readFile(join(directory, "played.json"), "utf8"))
    try {
      expect(await core.play(core.library[0], signal)).toBe("Playback finished.")
      const local = await capture()
      expect(local).toMatchObject({ regular: true, size, tail: Buffer.from("tail").toString("hex") })
      expect(local.args.slice(-6)).toEqual(["-format_whitelist", AUDIO_FORMATS, "-protocol_whitelist", "fd,pipe", "-i", "fd:"])

      expect(await audition(entry, Buffer.from("provider bytes"), signal)).toBe("Playback finished.")
      const stream = await capture()
      expect(stream).toMatchObject({ regular: false, tail: Buffer.from("ytes").toString("hex") })
      expect(stream.args.slice(-6)).toEqual(["-format_whitelist", AUDIO_FORMATS, "-protocol_whitelist", "pipe", "-i", "pipe:0"])
    } finally {
      if (previous === undefined) delete process.env.OBORO_FFPLAY
      else process.env.OBORO_FFPLAY = previous
      await core.close()
    }
  })
})
