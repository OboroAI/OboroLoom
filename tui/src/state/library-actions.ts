import { createMemo, createSignal, onCleanup } from "solid-js"
import type { Accessor } from "solid-js"
import { duration, errorMessage, singleLine } from "../format"
import { libraryKinds } from "../constants/search"
import { describeRequest } from "../search-input"
import type { TrackAction } from "../types/music-view"
import type { MusicCore, Track } from "../types/core"
import type { Rating, SearchRequest } from "../types/search"
import type { SetupEditorState, SetupFormValues, Tab } from "../types/tui"
import type { createSearchState } from "./search"

export function createLibraryActions(core: Accessor<MusicCore>, search: ReturnType<typeof createSearchState>,
  editor: SetupEditorState, tab: Accessor<Tab>, navigate: (tab: Tab) => void,
  selected: Accessor<Track | undefined>, resetSelection: () => void) {
  const [message, setMessage] = createSignal("")
  const [task, setTask] = createSignal<AbortController>()
  const [queue, setQueue] = createSignal<{track: Track; source: string; reason: string}[]>([])
  const [details, setDetails] = createSignal<string[]>([])
  const [savedRequest, setSavedRequest] = createSignal<SearchRequest>()
  onCleanup(() => task()?.abort())

  function replay(request: SearchRequest) {
    setSavedRequest(request)
    navigate("Discovery")
    search.setQuery("Discovery", request.text ?? "")
    void search.run("Discovery", describeRequest(request), resetSelection, request)
  }

  function submit(text: string) {
    const previous = savedRequest()
    if (previous?.referenceId && !text.trim()) return replay(previous)
    const request = { ...previous, referenceId: undefined, fragment: undefined, text: text.trim() }
    return replay(request)
  }

  function openOptions(request = savedRequest() ?? { text: search.views.Discovery.query }, hint = "") {
    const fields: SetupFormValues = { ...request.preferences, description: request.text, track: request.referenceId,
      diversity: request.diversity, depth: request.depth ?? core().discovery.settings.depth,
      model: request.model ?? core().discovery.settings.model, start: request.fragment?.startSeconds.toString(),
      end: request.fragment?.endSeconds.toString() }
    editor.open("options", fields, hint)
  }

  function similar(fragment = false) {
    const track = selected()
    if (!track || search.kind() !== "track") return
    const request: SearchRequest = { referenceId: track.id, model: core().discovery.settings.model }
    if (fragment) openOptions(request, `${singleLine(track.title)} · duration ${duration(track.duration)} · choose 1–120 seconds`)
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

  async function run(label: string, work: (signal: AbortSignal) => Promise<string>) {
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
    void run("Building vector index…", async signal => {
      const result = await core().index(signal, event => {
        if (!signal.aborted) setMessage(`${event.message ?? "Indexing"} · ${event.completed ?? 0}/${event.total ?? "?"}`)
      })
      return `Index · ${JSON.stringify(result)}`
    })
  }

  function play(track = selected()) {
    if (track) void run(`Playing · ${singleLine(track.title)} · Esc to stop`, signal => core().play(track, signal))
  }

  function smartQueue() {
    const track = selected()
    if (!track) return
    void run("Preparing smart queue…", async signal => {
      const entries = await core().queue(track.id, [], 24, signal)
      signal.throwIfAborted()
      setQueue(entries)
      if (!entries.length) return "Queue is empty."
      if (tab() === "Library") navigate("Memory")
      return ""
    })
  }

  function playQueue() {
    const playable = queue().filter(({track}) => track.canPreview ?? track.hasAudio)
    if (!playable.length) { setMessage("The queue has no playable recordings."); return }
    void run("Starting queue…", async signal => {
      for (const [i, item] of playable.entries()) {
        signal.throwIfAborted()
        setMessage(`${i + 1}/${playable.length} · ${singleLine(item.track.title)} · ${item.source}`)
        await core().play(item.track, signal)
      }
      return "Queue finished."
    })
  }

  function enrich() {
    const track = selected()
    if (!track) return
    void run("Loading credits and links…", async signal => {
      const fields = await core().enrich(track, signal)
      signal.throwIfAborted()
      setDetails([
        ...fields.artists.map(row => `Artist · ${row.name} · ${row.provider}`),
        ...fields.releases.map(row => `Release · ${row.title} ${row.date ?? ""} · ${row.provider}`),
        ...fields.topTracks.map(row => `Top track · ${row.title} — ${row.artist}`),
        ...fields.similarArtists.map(row => `Similar · ${row.name} · ${row.provider}`),
        ...fields.links.map(row => `${row.provider} · ${row.url} ${row.attribution ?? ""}`),
        ...fields.warnings,
      ].map(singleLine))
      navigate("Memory")
      return `Details · ${singleLine(track.title)}`
    })
  }

  function playbackCommand(track: Track): TrackAction[] {
    const audio = track.canPreview ?? track.hasAudio
    if (!audio && !track.url) return []
    return [{ key: "p", label: audio ? "Play" : "Open link", run: () => play() }]
  }

  const trackCommands = createMemo(() => {
    const track = selected()
    const page = tab()
    if (!track) return []
    if (page === "Library" && search.kind() !== "track") return []
    if (page !== "Library" && page !== "Discovery") return []

    const commands = playbackCommand(track)
    if (page === "Library") {
      commands.push({ key: "s", label: "Similar", run: () => similar() },
        { key: "f", label: "Fragment", run: () => similar(true) },
        { key: "y", label: "Queue", run: smartQueue })
    } else if (search.lastDiscovery()?.searchId) {
      commands.push({ key: "l", label: "Like", run: () => void rate("like") },
        { key: "d", label: "Dislike", run: () => void rate("dislike") },
        { key: "n", label: "Known", run: () => void rate("known") })
    }
    commands.push({ key: "e", label: "Credits", run: enrich })
    return commands
  })

  function trackShortcut(key: string) {
    const command = trackCommands().find(command => command.key === key)
    if (!command) return false
    command.run()
    return true
  }

  function shortcut(key: string) {
    if (tab() === "Library") {
      switch (key) {
        case "g": changeKind(); return true
        case "i": editor.open("import"); return true
        case "b": index(); return true
      }
    }
    if (tab() === "Discovery") {
      switch (key) {
        case "o": openOptions(); return true
        case "x": search.cancel("Discovery"); return true
        case "r": search.reset("Discovery"); setSavedRequest(undefined); return true
      }
    }
    return trackShortcut(key)
  }

  return { trackCommands, trackShortcut, replay, submit, similar, openOptions, changeKind, rate, index, play, playQueue, smartQueue, enrich, message, details, queue, task,
    shortcut, cancel, clear() { cancel(); setQueue([]); setDetails([]); setMessage(""); setSavedRequest(undefined) } }
}
