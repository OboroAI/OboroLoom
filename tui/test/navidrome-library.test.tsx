import { expect, test } from "bun:test"
import { join } from "node:path"
import { loadMusicCore } from "../src/core"
import { withCleanConfig } from "../test-support/app"
import { runTestCli } from "../test-support/cli"

test("CLI and TUI library filters find server artists and albums on a profile without local music", async () => {
  await withCleanConfig(async (directory) => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(req) {
        const params = new URL(req.url).searchParams
        const kind = Number(params.get("artistCount")) > 0 ? "artist" : "album"
        return Response.json({
          "subsonic-response": {
            status: "ok",
            searchResult3: {
              [kind]: [{ id: "1", name: params.get("query"), artist: "Solo" }],
            },
          },
        })
      },
    })
    const providerFile = join(directory, "providers.json")
    try {
      await Bun.write(
        providerFile,
        JSON.stringify({
          navidrome: {
            enabled: true,
            url: server.url.href,
            username: "owner",
            password: "mock",
          },
        }),
      )
      const initial = await loadMusicCore()
      const core = await initial.configure({
        providerFile,
        listenBrainz: false,
      })
      try {
        const signal = new AbortController().signal
        expect((await core.filter("Solo", signal, "artist"))[0].title).toBe(
          "Solo",
        )
        const rows = await runTestCli(
          directory,
          "library",
          "Tide",
          "--kind",
          "album",
        )
        expect(rows).toHaveLength(1)
        expect(rows[0].title).toBe("Tide")
        expect(rows[0].provider).toBe("navidrome")
      } finally {
        await core.close()
        await initial.close()
      }
    } finally {
      await server.stop(true)
    }
  })
})
