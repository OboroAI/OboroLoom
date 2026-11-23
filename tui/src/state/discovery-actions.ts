import { createSignal } from "solid-js"
import { libraryKinds } from "../constants/search"
import { duration, singleLine } from "../format"
import { describeRequest } from "../search-input"
import type { DiscoveryActionsOptions } from "../types/library-actions"
import type { Rating, SearchRequest } from "../types/search"
import type { SetupFormValues } from "../types/setup"

export function createDiscoveryActions({
  core,
  search,
  editor,
  navigate,
  selected,
  resetSelection,
}: DiscoveryActionsOptions) {
  const [savedRequest, setSavedRequest] = createSignal<SearchRequest>()

  function replay(request: SearchRequest) {
    setSavedRequest(request)
    navigate("Discovery")
    search.setQuery("Discovery", request.text ?? "")
    void search.run(
      "Discovery",
      describeRequest(request),
      resetSelection,
      request,
    )
  }

  function submit(text: string) {
    const previous = savedRequest()
    if (previous?.referenceId && !text.trim()) return replay(previous)

    replay({
      ...previous,
      referenceId: undefined,
      fragment: undefined,
      text: text.trim(),
    })
  }

  function openOptions(
    request = savedRequest() ?? { text: search.views.Discovery.query },
    hint = "",
  ) {
    const fields: SetupFormValues = {
      ...request.preferences,
      description: request.text,
      track: request.referenceId,
      diversity: request.diversity,
      depth: request.depth ?? core().discovery.settings.depth,
      model: request.model ?? core().discovery.settings.model,
      start: request.fragment?.startSeconds.toString(),
      end: request.fragment?.endSeconds.toString(),
    }

    editor.open("options", fields, hint)
  }

  function similar(fragment = false) {
    const track = selected()
    if (!track || search.kind() !== "track") return

    const request: SearchRequest = {
      referenceId: track.id,
      model: core().discovery.settings.model,
    }

    if (fragment)
      openOptions(
        request,
        `${singleLine(track.title)} · duration ${duration(track.duration)} · choose 1–120 seconds`,
      )
    else replay(request)
  }

  function changeKind() {
    const current = libraryKinds.indexOf(search.kind())
    search.setKind(libraryKinds[(current + 1) % libraryKinds.length])
    void search.run("Library", search.views.Library.query, resetSelection)
  }

  async function rate(rating: Rating) {
    const track = selected()
    const searchId = search.lastDiscovery()?.searchId
    if (track && searchId) await search.rate(searchId, track.id, rating)
  }

  return {
    replay,
    submit,
    similar,
    openOptions,
    changeKind,
    rate,
    clearRequest: () => setSavedRequest(undefined),
    reset() {
      search.reset("Discovery")
      setSavedRequest(undefined)
    },
  }
}
