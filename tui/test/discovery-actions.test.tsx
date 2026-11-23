import { expect, test } from "bun:test"
import { createRoot } from "solid-js"
import { loadMusicCore } from "../src/core"
import { createDiscoveryActions } from "../src/state/discovery-actions"
import { createSearchState } from "../src/state/search"
import { createSetupEditor } from "../src/state/setup-editor"
import type { SearchOptions, SearchRequest } from "../src/types/search"
import { withCleanConfig } from "../test-support/app"

test("text searches preserve preferences and remove the previous reference and fragment", async () => {
  await withCleanConfig(async () => {
    const core = await loadMusicCore()
    const requests: SearchOptions[] = []
    core.search = async (request) => {
      requests.push(request)
      return {
        results: [],
        warnings: [],
        providers: [],
        stats: { candidateCount: 0, analyzedCount: 0, failedCount: 0 },
      }
    }
    const scope = createRoot((dispose) => {
      const search = createSearchState(() => core)
      const editor = createSetupEditor(
        () => core,
        () => {},
        () => {},
      )
      const actions = createDiscoveryActions({
        core: () => core,
        search,
        editor,
        navigate: () => {},
        selected: () => undefined,
        resetSelection: () => {},
      })

      return { actions, search, editor, dispose }
    })

    try {
      const previous: SearchRequest = {
        referenceId: "recording",
        fragment: { startSeconds: 10, endSeconds: 20 },
        preferences: { genre: "jazz", tempo: "slow" },
        model: "clap",
        depth: "deep",
      }
      scope.actions.replay(previous)
      scope.actions.submit("  ambient  ")

      expect(requests.at(-1)).toMatchObject({
        text: "ambient",
        referenceId: undefined,
        fragment: undefined,
        preferences: previous.preferences,
        model: "clap",
        depth: "deep",
      })
      expect(requests[0].signal?.aborted).toBe(true)

      scope.actions.openOptions()
      expect(scope.editor.values).toMatchObject({
        description: "ambient",
        genre: "jazz",
        tempo: "slow",
      })
      expect([
        scope.editor.values.track,
        scope.editor.values.start,
        scope.editor.values.end,
      ]).toEqual([undefined, undefined, undefined])

      scope.actions.clearRequest()
      scope.actions.submit("rock")
      expect(requests.at(-1)?.preferences).toBeUndefined()
      expect(requests.at(-1)?.referenceId).toBeUndefined()
    } finally {
      scope.dispose()
      await core.close()
    }
  })
})
