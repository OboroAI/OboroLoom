import { createCliRenderer } from "@opentui/core"
import { render } from "@opentui/solid"
import { For, Match, Show, Switch } from "solid-js"
import { InfoPane } from "./components/InfoPane"
import { SearchPane } from "./components/SearchPane"
import { TrackDetails } from "./components/TrackDetails"
import { Button, Line } from "./components/controls"
import { colors, shortcuts, tabs } from "./constants/tui"
import { createTuiState } from "./state/tui"
import type { MusicCore } from "./types/core"
import type { AppProps } from "./types/tui"

export function App(props: AppProps) {
  const state = createTuiState(props.core)

  return <box width="100%" height="100%" backgroundColor={colors.background} flexDirection="column" overflow="hidden">
    <Show when={state.size().width >= 22 && state.size().height >= 8} fallback={<text fg={colors.muted}>Resize · q quit</text>}>
      <box height={1} flexShrink={0} paddingX={1} flexDirection="row">
        <Line color={colors.accent} grow><strong>oboro music</strong></Line>
        <Show when={state.size().width >= 39}>
          <Line color={colors.muted}>Music Core · {state.catalogStatus()}</Line>
        </Show>
      </box>
      <box flexShrink={0} backgroundColor={colors.panel} flexDirection="column" border={["bottom"]} borderColor={colors.border}>
        <Show when={state.compactTabs()} fallback={
          <For each={state.fullTabs() ? [tabs] : [tabs.slice(0, 3), tabs.slice(3)]}>{(group) =>
            <box flexDirection="row" height={1}>
              <For each={group}>{(name) => <Button label={state.fullTabs() ? `${tabs.indexOf(name) + 1} ${name}` : name}
                action={() => state.navigate(name)} active={state.tab() === name} />}</For>
            </box>
          }</For>
        }>
          <box flexDirection="row" height={1}>
            <Button label="‹" action={() => state.cycle(-1)} />
            <Button label={`${tabs.indexOf(state.tab()) + 1} ${state.tab()}`} active action={() => state.navigate(state.tab())} />
            <Button label="›" action={() => state.cycle(1)} />
          </box>
        </Show>
      </box>

      <Switch>
        <Match when={state.overlay() === "help"}>
          <scrollbox flexGrow={1} minHeight={0} paddingX={1}>
            <Line color={colors.accent}><strong>Keyboard shortcuts</strong></Line>
            <For each={shortcuts}>{([key, behavior]) =>
              <text fg={colors.text}><strong>{key}</strong>{"  "}{behavior}</text>
            }</For>
          </scrollbox>
        </Match>
        <Match when={state.overlay() === "track" && state.chosen()} keyed>
          {(track) => <scrollbox flexGrow={1} minHeight={0} paddingX={1}><TrackDetails track={track} /></scrollbox>}
        </Match>
        <Match when={state.searchTab()}><SearchPane state={state} /></Match>
        <Match when={state.infoTab()} keyed>{(tab) => <InfoPane state={state} tab={tab} />}</Match>
      </Switch>

      <box flexDirection="row" height={1} flexShrink={0} backgroundColor={colors.panel} paddingLeft={1}>
        <Line grow color={colors.muted}>{state.footerHint()}</Line>
        <Button label={state.overlay() ? "Back" : "? keys"} action={() => state.overlay() ? state.closeOverlay() : state.openHelp()} />
        <Button label="q quit" action={state.quit} />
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
