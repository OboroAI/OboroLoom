import { createSignal, onCleanup } from "solid-js"
import { errorMessage, playbackLabel, singleLine } from "../format"
import type { QueueEntry } from "../types/integrations"
import type { LibraryActionsOptions } from "../types/library-actions"
import { createDiscoveryActions } from "./discovery-actions"

export function createLibraryActions(options: LibraryActionsOptions) {
  const { core, search, editor, tab, navigate, selected } = options
  const { clearRequest, reset, ...discovery } = createDiscoveryActions(options)
  const [message, setMessage] = createSignal("")
  const [task, setTask] = createSignal<AbortController>()
  const [queue, setQueue] = createSignal<QueueEntry[]>([])
  const [details, setDetails] = createSignal<string[]>([])

  onCleanup(() => task()?.abort())

  async function run(
    label: string,
    work: (signal: AbortSignal) => Promise<string>,
  ) {
    task()?.abort()
    const controller = new AbortController()
    setTask(controller)
    setMessage(label)

    try {
      const result = await work(controller.signal)
      if (!controller.signal.aborted) setMessage(result)
    } catch (error) {
      if (!controller.signal.aborted) setMessage(errorMessage(error))
    } finally {
      if (task() === controller) setTask(undefined)
    }
  }

  function cancel() {
    if (!task()) return false

    task()?.abort()
    setTask(undefined)
    setMessage("Cancelled")

    return true
  }

  function index() {
    void run("Building vector index…", async (signal) => {
      const result = await core().index(signal, (event) => {
        if (!signal.aborted)
          setMessage(
            `${event.message ?? "Indexing"} · ${event.completed ?? 0}/${event.total ?? "?"}`,
          )
      })
      return `Index · ${JSON.stringify(result)}`
    })
  }

  function play(track = selected()) {
    if (!track) return
    const label =
      playbackLabel(track) === "Open link"
        ? "Opening link…"
        : `Playing · ${singleLine(track.title)}`
    void run(label, (signal) => core().play(track, signal))
  }

  function smartQueue() {
    const track = selected()
    if (!track) return

    void run("Preparing smart queue…", async (signal) => {
      const entries = await core().queue(track.id, [], 24, signal)
      signal.throwIfAborted()
      setQueue(entries)

      return entries.length
        ? `Queue · ${entries.length} tracks · open Memory`
        : "Queue is empty."
    })
  }

  function playQueue() {
    const playable = queue().filter(
      ({ track }) => track.canPreview ?? track.hasAudio,
    )
    if (!playable.length) {
      setMessage("The queue has no playable recordings.")
      return
    }

    void run("Starting queue…", async (signal) => {
      for (const [i, item] of playable.entries()) {
        signal.throwIfAborted()
        setMessage(
          `${i + 1}/${playable.length} · ${singleLine(item.track.title)} · ${item.source}`,
        )
        await core().play(item.track, signal)
      }

      return "Queue finished."
    })
  }

  function enrich() {
    const track = selected()
    if (!track) return

    void run("Loading credits and links…", async (signal) => {
      const fields = await core().enrich(track, signal)
      signal.throwIfAborted()
      setDetails(
        [
          ...fields.artists.map(
            (row) => `Artist · ${row.name} · ${row.provider}`,
          ),
          ...fields.releases.map(
            (row) =>
              `Release · ${row.title} ${row.date ?? ""} · ${row.provider}`,
          ),
          ...fields.topTracks.map(
            (row) => `Top track · ${row.title} — ${row.artist}`,
          ),
          ...fields.similarArtists.map(
            (row) => `Similar · ${row.name} · ${row.provider}`,
          ),
          ...fields.links.map(
            (row) => `${row.provider} · ${row.url} ${row.attribution ?? ""}`,
          ),
          ...fields.warnings,
        ].map(singleLine),
      )
      navigate("Memory")

      return `Details · ${singleLine(track.title)}`
    })
  }

  function shortcut(key: string) {
    if (tab() === "Library") {
      switch (key) {
        case "s":
          discovery.similar()
          return true
        case "f":
          discovery.similar(true)
          return true
        case "g":
          discovery.changeKind()
          return true
        case "i":
          editor.open("import")
          return true
        case "b":
          index()
          return true
        case "y":
          smartQueue()
          return true
        case "p":
          play()
          return true
        case "e":
          enrich()
          return true
      }
    }

    if (tab() === "Discovery") {
      switch (key) {
        case "o":
          discovery.openOptions()
          return true
        case "x":
          search.cancel("Discovery")
          return true
        case "r":
          reset()
          return true
        case "l":
          void discovery.rate("like")
          return true
        case "p":
          play()
          return true
        case "d":
          void discovery.rate("dislike")
          return true
        case "n":
          void discovery.rate("known")
          return true
        case "e":
          enrich()
          return true
      }
    }

    return false
  }

  return {
    ...discovery,
    index,
    play,
    playQueue,
    smartQueue,
    enrich,
    message,
    details,
    queue,
    task,
    shortcut,
    cancel,
    clear() {
      cancel()
      setQueue([])
      setDetails([])
      setMessage("")
      clearRequest()
    },
  }
}
