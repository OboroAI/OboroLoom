import { createCliRenderer } from "@opentui/core"
import { render } from "@opentui/solid"
import { Match, Show, Switch } from "solid-js"
import { CommandBar } from "./components/CommandBar"
import { HelpPane } from "./components/HelpPane"
import { InfoPane } from "./components/InfoPane"
import { ProvidersPane } from "./components/ProvidersPane"
import { SearchPane } from "./components/SearchPane"
import { SetupEditor } from "./components/SetupEditor"
import { TabBar } from "./components/TabBar"
import { TrackInspector } from "./components/TrackInspector"
import { colors } from "./constants/tui"
import { createTuiState } from "./state/tui"
import type { MusicCore } from "./types/core"
import type { AppProps } from "./types/tui"

export function App(props: AppProps) {
  const state = createTuiState(props.core)

  return <box width="100%" height="100%" backgroundColor={colors.background} flexDirection="column" overflow="hidden">
    <Show when={state.layout.fits()} fallback={<text fg={colors.muted}>{state.t("Resize terminal")}</text>}>
      <TabBar state={state} />

      <Switch>
        <Match when={state.setupEditor.isOpen()}>
          <SetupEditor t={state.t} editor={state.setupEditor} />
        </Match>

        <Match when={state.overlay() === "help"}>
          <HelpPane state={state} />
        </Match>

        <Match when={state.overlay() === "track" && state.list.chosen()}>
          <scrollbox flexGrow={1} minHeight={0} focusable focused paddingX={1} paddingTop={state.layout.infoPadding()}>
            <TrackInspector state={state} />
          </scrollbox>
        </Match>

        <Match when={state.searchTab()}><SearchPane state={state} /></Match>
        <Match when={state.tab() === "Providers"}><ProvidersPane state={state} /></Match>
        <Match when={state.infoTab()} keyed>{(tab) => <InfoPane state={state} tab={tab} />}</Match>
      </Switch>

      <CommandBar state={state} />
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
