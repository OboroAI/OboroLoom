import { createCliRenderer, MouseButton, type BoxRenderable } from "@opentui/core"
import { render, useKeyboard, useRenderer, useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createSignal, For, Match, onCleanup, Show, Switch, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import { errorMessage, singleLine, type MusicCore, type Track } from "./core"

const colors = {
  background: "#131119", panel: "#1E1B27", border: "#3F384D",
  text: "#EDE8F5", muted: "#A9A1B8", accent: "#CDBBFF",
}
const tabs = ["Discovery", "Library", "Memory", "Model", "Providers", "Settings"] as const
type Tab = typeof tabs[number]
type SearchTab = "Discovery" | "Library"

function isSearchTab(tab: Tab): tab is SearchTab {
  return tab === "Discovery" || tab === "Library"
}

function duration(seconds?: number) {
  if (seconds === undefined) return "—"
  const value = Math.floor(seconds)
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`
}

function Line(props: { children: JSX.Element; color?: string; grow?: boolean; width?: number }) {
  return <text fg={props.color ?? colors.text} wrapMode="none" truncate selectable={false}
    height={1} flexGrow={props.grow ? 1 : 0} flexBasis={props.grow ? 0 : undefined}
    flexShrink={props.grow ? 1 : 0} minWidth={0} width={props.width}>{props.children}</text>
}

function Button(props: { label: string; action: () => void; active?: boolean; width?: number }) {
  return <box backgroundColor={props.active ? colors.accent : colors.panel} height={1}
    width={props.width} paddingX={1} flexShrink={0} overflow="hidden"
    onMouseDown={(event) => { if (event.button === MouseButton.LEFT) props.action() }}>
    <Line color={props.active ? colors.background : colors.muted}>{props.label}</Line>
  </box>
}

function TrackDetails(props: { track: Track }) {
  return <>
    <text fg={colors.accent} selectable={false}><strong>{singleLine(props.track.title)}</strong></text>
    <text fg={colors.text} selectable={false}>{singleLine(props.track.artist)}</text>
    <Show when={props.track.album}><text fg={colors.muted}>Album  {singleLine(props.track.album!)}</text></Show>
    <Show when={props.track.genre}><text fg={colors.muted}>Genre  {singleLine(props.track.genre!)}</text></Show>
    <Show when={props.track.duration !== undefined}><text fg={colors.muted}>Time   {duration(props.track.duration)}</text></Show>
  </>
}

const shortcuts = [
  ["1–6", "Open a tab"], ["Tab / Shift+Tab", "Switch tabs"],
  ["← / →", "Switch tabs outside search"], ["/", "Focus search"],
  ["Enter", "Search or open track details"], ["↑ / ↓   j / k", "Select a track"],
  ["PgUp / PgDn", "Move by a page"], ["Esc", "Leave search, close details or cancel a search"],
  ["?", "Show shortcuts"], ["q / Ctrl+C", "Quit"],
]

type SearchView = { query: string; submitted: string; results: Track[] | undefined; notice: string }
const newSearchView = (): SearchView => ({ query: "", submitted: "", results: undefined, notice: "" })

export function App(props: { core: MusicCore }) {
  const renderer = useRenderer()
  const size = useTerminalDimensions()
  const [tab, setTab] = createSignal<Tab>("Discovery")
  const [editing, setEditing] = createSignal(false)
  const [overlay, setOverlay] = createSignal<"help" | "track">()
  const [pending, setPending] = createSignal(false)
  const [selected, setSelected] = createSignal(0)
  const [top, setTop] = createSignal(0)
  const [rowCount, setRowCount] = createSignal(1)
  const [views, setViews] = createStore({ Discovery: newSearchView(), Library: newSearchView() })
  let request: AbortController | undefined
  let list: BoxRenderable | undefined

  const wide = () => size().width >= 92 && size().height >= 13
  const fullTabs = () => size().width >= 68
  const compactTabs = () => size().width < 28 || (size().height < 10 && !fullTabs())
  const searchTab = () => { const page = tab(); return isSearchTab(page) ? page : undefined }
  const view = () => views[searchTab() ?? "Discovery"]
  const rows = createMemo(() => searchTab() ? view().results ?? (tab() === "Library" ? props.core.library : []) : [])
  const chosen = () => rows()[selected()]
  const visibleRows = createMemo(() => rows().slice(top(), top() + rowCount()))

  function resetSelection() {
    setSelected(0)
    setTop(0)
  }

  createEffect(() => {
    const cursor = selected()
    const capacity = rowCount()
    const maxTop = Math.max(0, rows().length - capacity)
    setTop((current) => Math.min(maxTop, Math.max(cursor - capacity + 1, Math.min(current, cursor))))
  })

  function cancel() {
    request?.abort()
    request = undefined
    setPending(false)
  }
  onCleanup(cancel)

  function navigate(next: Tab) {
    if (next !== tab()) {
      cancel()
      resetSelection()
      setTab(next)
    }
    setEditing(false)
    setOverlay(undefined)
  }

  function cycle(offset: number) {
    navigate(tabs[(tabs.indexOf(tab()) + offset + tabs.length) % tabs.length])
  }

  function move(amount: number) {
    setSelected((index) => Math.max(0, Math.min(rows().length - 1, index + amount)))
  }

  async function submit(text: string) {
    const page = searchTab()
    if (!page) return
    cancel()
    setEditing(false)
    setOverlay(undefined)
    const query = text.trim()
    if (!query || props.core.catalog !== "ready") {
      setViews(page, { submitted: "", results: undefined, notice: "" })
      resetSelection()
      return
    }
    const controller = new AbortController()
    request = controller
    setPending(true)
    try {
      const { results, warnings } = page === "Discovery"
        ? await props.core.search({ text: query, signal: controller.signal })
        : { results: await props.core.filter(query, controller.signal), warnings: [] }
      if (request !== controller) return
      setViews(page, { submitted: query, results, notice: warnings.map(singleLine).join(" · ") })
      resetSelection()
    } catch (error) {
      if (request === controller) {
        setViews(page, { submitted: query, results: [], notice: errorMessage(error) })
        resetSelection()
      }
    } finally {
      if (request === controller) {
        request = undefined
        setPending(false)
      }
    }
  }

  function focusSearch() {
    if (!searchTab()) navigate("Discovery")
    setOverlay(undefined)
    setEditing(true)
  }

  function openHelp() {
    setEditing(false)
    setOverlay((current) => current === "help" ? undefined : "help")
  }

  useKeyboard((key) => {
    const { name } = key
    if (key.ctrl && name === "c") {
      key.preventDefault()
      renderer.destroy()
      return
    }
    if (name === "escape") {
      key.preventDefault()
      if (editing()) setEditing(false)
      else if (overlay()) setOverlay(undefined)
      else cancel()
      return
    }
    if (name === "tab") {
      key.preventDefault()
      cycle(key.shift ? -1 : 1)
      return
    }
    if (editing() || key.ctrl || key.meta || key.super) return
    if (name === "q") renderer.destroy()
    else if (key.sequence === "?") openHelp()
    else if (key.sequence === "/") { key.preventDefault(); focusSearch() }
    else if (/^[1-6]$/.test(name)) navigate(tabs[Number(name) - 1])
    else if (name === "left" || name === "right") cycle(name === "left" ? -1 : 1)
    else if (!overlay() && searchTab()) {
      if (name === "up" || name === "k") move(-1)
      if (name === "down" || name === "j") move(1)
      if (name === "pageup") move(-rowCount())
      if (name === "pagedown") move(rowCount())
      if (name === "return" && chosen()) setOverlay("track")
    }
  })

  const tableLabel = () => {
    if (pending()) return "Searching Music Core…"
    if (view().notice) return view().notice
    if (props.core.error) return props.core.error
    if (props.core.catalog === "missing") return "Load a catalog with --catalog <file>."
    if (view().results?.length === 0) return "No matches. Try another query."
    if (view().submitted) {
      const count = rows().length
      return `${count} ${count === 1 ? "match" : "matches"} · ${singleLine(view().submitted)}`
    }
    if (tab() === "Library") return rows().length ? `${rows().length} tracks` : "This catalog is empty."
    return "Search by title, artist, album or genre."
  }

  return <box width="100%" height="100%" backgroundColor={colors.background} flexDirection="column" overflow="hidden">
    <Show when={size().width >= 22 && size().height >= 8} fallback={<text fg={colors.muted}>Resize · q quit</text>}>
      <box height={1} flexShrink={0} paddingX={1} flexDirection="row">
        <Line color={colors.accent} grow><strong>oboro music</strong></Line>
        <Show when={size().width >= 39}>
          <Line color={colors.muted}>Music Core · {props.core.error ? "catalog error" : "local"}</Line>
        </Show>
      </box>
      <box flexShrink={0} backgroundColor={colors.panel} flexDirection="column" border={["bottom"]} borderColor={colors.border}>
        <Show when={compactTabs()} fallback={
          <For each={fullTabs() ? [tabs] : [tabs.slice(0, 3), tabs.slice(3)]}>{(group) =>
            <box flexDirection="row" height={1}>
              <For each={group}>{(name) => <Button label={fullTabs() ? `${tabs.indexOf(name) + 1} ${name}` : name}
                action={() => navigate(name)} active={tab() === name} />}</For>
            </box>}
          </For>
        }>
          <box flexDirection="row" height={1}>
            <Button label="‹" action={() => cycle(-1)} />
            <Button label={`${tabs.indexOf(tab()) + 1} ${tab()}`} active action={() => navigate(tab())} />
            <Button label="›" action={() => cycle(1)} />
          </box>
        </Show>
      </box>

      <Switch>
        <Match when={overlay() === "help"}>
          <scrollbox flexGrow={1} minHeight={0} paddingX={1}>
            <Line color={colors.accent}><strong>Keyboard shortcuts</strong></Line>
            <For each={shortcuts}>{([key, behavior]) =>
              <text fg={colors.text}><strong>{key}</strong>{"  "}{behavior}</text>}
            </For>
          </scrollbox>
        </Match>
        <Match when={overlay() === "track" && chosen()} keyed>
          {(track) => <scrollbox flexGrow={1} minHeight={0} paddingX={1}><TrackDetails track={track} /></scrollbox>}
        </Match>
        <Match when={searchTab()}>
          <box flexDirection="row" flexGrow={1} minHeight={0}>
            <box flexGrow={1} flexBasis={0} minWidth={0} flexDirection="column" overflow="hidden">
              <box flexDirection="row" height={1} flexShrink={0} marginTop={size().height >= 13 ? 1 : 0}
                backgroundColor={colors.panel} paddingLeft={1}>
                <Line color={editing() ? colors.accent : colors.muted} width={2}>/</Line>
                <input id="search" flexGrow={1} flexBasis={0} minWidth={1} focused={editing()}
                  value={view().query} placeholder={tab() === "Library" ? "Filter library" : "Search tracks"}
                  textColor={colors.text} focusedTextColor={colors.text} placeholderColor={colors.muted}
                  backgroundColor={colors.panel} focusedBackgroundColor={colors.panel} cursorColor={colors.accent}
                  onMouseDown={(event) => { if (event.button === MouseButton.LEFT) focusSearch() }}
                  onInput={(value) => { const page = searchTab(); if (page) setViews(page, "query", value) }}
                  onSubmit={(value) => { void submit(value) }} />
                <Button label={size().width >= 40 ? "Search ↵" : "↵"} action={() => { void submit(view().query) }} />
              </box>
              <box height={1} flexShrink={0} paddingX={1} overflow="hidden">
                <text fg={colors.muted} wrapMode="none" truncate>{tableLabel()}</text>
              </box>
              <box id="tracks" ref={list} flexGrow={1} minHeight={0} overflow="hidden"
                onSizeChange={() => setRowCount(Math.max(1, list?.height ?? 1))}
                onMouseScroll={(event) => {
                  const direction = event.scroll?.direction
                  if (direction === "up" || direction === "down") move(direction === "up" ? -3 : 3)
                }}>
                <For each={visibleRows()}>{(track, index) => {
                  const cursor = () => top() + index()
                  const active = () => cursor() === selected()
                  return <box height={1} flexShrink={0} paddingX={1} flexDirection="row" overflow="hidden"
                    backgroundColor={active() ? colors.panel : colors.background}
                    onMouseDown={(event) => {
                      if (event.button !== MouseButton.LEFT) return
                      setEditing(false)
                      setSelected(cursor())
                      if (!wide()) setOverlay("track")
                    }}>
                    <Line width={2} color={colors.accent}>{active() ? "▎" : " "}</Line>
                    <Line grow color={active() ? colors.accent : colors.text}>{singleLine(track.title)}</Line>
                    <Line grow color={colors.muted}>{singleLine(track.artist)}</Line>
                    <Show when={size().width >= 53}><Line width={6} color={colors.muted}>{duration(track.duration)}</Line></Show>
                  </box>
                }}</For>
              </box>
            </box>
            <Show when={wide()}>
              <scrollbox width={29} flexShrink={0} minHeight={0} border={["left"]} borderColor={colors.border}
                paddingX={1} paddingTop={1}>
                <Line color={colors.muted}>TRACK DETAILS</Line>
                <Show when={chosen()} fallback={<text fg={colors.muted}>Select a track to see its metadata.</text>}>
                  {(track) => <TrackDetails track={track()} />}
                </Show>
              </scrollbox>
            </Show>
          </box>
        </Match>
        <Match when={true}>
          <scrollbox flexGrow={1} minHeight={0} paddingX={1} paddingTop={1}>
            <Line color={colors.accent}><strong>{tab()}</strong></Line>
            <Switch>
              <Match when={tab() === "Memory"}><text fg={colors.muted}>Listening history is not connected.</text></Match>
              <Match when={tab() === "Model"}>
                <text fg={colors.text}>Search mode  Catalog metadata</text>
                <text fg={colors.muted}>Audio analyzer  Inactive</text>
              </Match>
              <Match when={tab() === "Providers"}>
                <text fg={colors.text}>Local tracks  {props.core.catalog}</text>
                <text fg={colors.muted}>ListenBrainz  Inactive</text>
              </Match>
              <Match when={tab() === "Settings"}>
                <text fg={colors.text}>Catalog  {singleLine(props.core.path)}</text>
                <text fg={colors.muted}>{props.core.error ?? "Set --catalog or OBORO_MUSIC_CATALOG to use another file."}</text>
              </Match>
            </Switch>
          </scrollbox>
        </Match>
      </Switch>

      <box flexDirection="row" height={1} flexShrink={0} backgroundColor={colors.panel} paddingLeft={1}>
        <Line grow color={colors.muted}>{overlay() ? "Esc back" : size().width >= 53 ? "Tab switch   / search   ↑↓ move" : "Tab   /   ↑↓"}</Line>
        <Button label={overlay() ? "Back" : "? keys"} action={() => overlay() ? setOverlay(undefined) : openHelp()} />
        <Button label="q quit" action={() => renderer.destroy()} />
      </box>
    </Show>
  </box>
}

export async function runTui(core: MusicCore) {
  const renderer = await createCliRenderer({
    screenMode: "alternate-screen",
    backgroundColor: colors.background,
    useMouse: true,
    consoleMode: "disabled",
    exitOnCtrlC: false,
  })
  try {
    await render(() => <App core={core} />, renderer)
    await renderer.closed
  } finally {
    renderer.destroy()
    await renderer.closed
  }
}
