import { createCliRenderer } from "@opentui/core"
import { render } from "@opentui/solid"
import { For, Match, Show, Switch } from "solid-js"
import { InfoPane } from "./components/InfoPane"
import { ProvidersPane } from "./components/ProvidersPane"
import { SearchPane } from "./components/SearchPane"
import { SetupEditor } from "./components/SetupEditor"
import { TabBar } from "./components/TabBar"
import { TrackDetails } from "./components/TrackDetails"
import { Button, Line } from "./components/controls"
import { colors, shortcuts } from "./constants/tui"
import { createTuiState } from "./state/tui"
import type { MusicCore } from "./types/core"
import type { AppProps } from "./types/tui"

export function App(props: AppProps) {
  const state = createTuiState(props.core)

  return <box width="100%" height="100%" backgroundColor={colors.background} flexDirection="column" overflow="hidden">
    <Show when={state.layout.fits()} fallback={<text fg={colors.muted}>Resize · q quit</text>}>
      <box height={1} flexShrink={0} paddingX={1} flexDirection="row">
        <Line color={colors.accent} grow><strong>oboro music</strong></Line>
        <Show when={state.layout.showHeaderStatus()}>
          <Line color={colors.muted}>Music Core · Ready</Line>
        </Show>
      </box>

      <TabBar state={state} />

      <Switch>
        <Match when={state.setupEditor.isOpen()}>
          <SetupEditor t={state.t} editor={state.setupEditor} />
        </Match>

        <Match when={state.overlay() === "help"}>
          <scrollbox flexGrow={1} minHeight={0} paddingX={1}>
            <Line color={colors.accent}><strong>{state.t("Keyboard shortcuts")}</strong></Line>
            <For each={shortcuts}>{([key, behavior]) =>
              <text fg={colors.text}><strong>{key}</strong>{"  "}{state.t(behavior)}</text>
            }</For>
          </scrollbox>
        </Match>

        <Match when={state.overlay() === "track" && state.list.details()} keyed>
          {(track) => <scrollbox flexGrow={1} minHeight={0} paddingX={1}><TrackDetails track={track} /></scrollbox>}
        </Match>

        <Match when={state.searchTab()}><SearchPane state={state} /></Match>
        <Match when={state.tab() === "Providers"}><ProvidersPane state={state} /></Match>
        <Match when={state.infoTab()} keyed>{(tab) => <InfoPane state={state} tab={tab} />}</Match>
      </Switch>

      <box flexDirection="row" height={1} flexShrink={0} backgroundColor={colors.panel} paddingLeft={1}>
        <Line grow color={colors.muted}>{state.t(state.footerHint())}</Line>
        <Button label={state.t(state.footerActionLabel())} action={state.footerAction} />
        <Button label={state.t("q quit")} action={state.quit} />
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
