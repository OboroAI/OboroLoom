import { createCliRenderer } from "@opentui/core"
import { render } from "@opentui/solid"
import { Show } from "solid-js"
import { AppContent } from "./components/AppContent"
import { AppFooter } from "./components/AppFooter"
import { AppHeader } from "./components/AppHeader"
import { NavigationOverlay } from "./components/NavigationOverlay"
import { NavigationPanel } from "./components/NavigationPanel"
import { SetupModal } from "./components/SetupModal"
import { DownloadsModal } from "./components/DownloadsModal"
import { ChoiceModal } from "./components/ChoiceModal"
import { HelpModal } from "./components/HelpModal"
import { ModelRemovalModal } from "./components/ModelRemovalModal"
import { colors, layout } from "./constants/tui"
import { createTuiState } from "./state/tui"
import type { MusicCore } from "./types/core"
import type { AppProps } from "./types/tui"

export function App(props: AppProps) {
  const state = createTuiState(props.core)

  return (
    <box
      width="100%"
      height="100%"
      backgroundColor={colors.modalBackdrop}
      flexDirection="column"
      overflow="hidden"
    >
      <Show
        when={state.layout.fits()}
        fallback={<text fg={colors.muted}>{state.t("Resize window")}</text>}
      >
        <box
          width="100%"
          flexGrow={1}
          minHeight={0}
          backgroundColor={colors.background}
          opacity={
            state.modalOpen() ? layout.providerModalBackgroundOpacity : 1
          }
        >
          <AppHeader state={state} />
          <box flexDirection="row" flexGrow={1} minHeight={0}>
            <Show when={state.navigation.docked()}>
              <NavigationPanel state={state} />
            </Show>
            <box flexGrow={1} flexBasis={0} minWidth={0} overflow="hidden">
              <AppContent state={state} />
            </box>
          </box>
          <AppFooter state={state} />
        </box>

        <Show when={state.navigation.menuOpen()}>
          <NavigationOverlay state={state} />
        </Show>
        <Show when={state.setupModalOpen()}>
          <SetupModal state={state} />
        </Show>
        <Show when={state.downloadsOpen()}>
          <DownloadsModal state={state} />
        </Show>
        <Show when={state.modesOpen()}>
          <ChoiceModal
            state={state}
            title={state.t("Select Mode")}
            picker={state.modePicker}
          />
        </Show>
        <Show when={state.depthOpen()}>
          <ChoiceModal
            state={state}
            title={state.t("Select Depth")}
            picker={state.depthPicker}
          />
        </Show>
        <Show when={state.helpOpen()}>
          <HelpModal state={state} />
        </Show>
        <Show when={state.models.removal.isOpen()}>
          <ModelRemovalModal state={state} />
        </Show>
      </Show>
    </box>
  )
}

export async function runTui(core: MusicCore) {
  const renderer = await createCliRenderer({
    screenMode: "alternate-screen",
    backgroundColor: colors.background,
    useMouse: true,
    enableMouseMovement: true,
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
