import { For, Show } from "solid-js"
import { countBarWidth } from "../constants/search-home"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { SearchToolsProps } from "../types/music-view"
import { RecordSleeve } from "./RecordSleeve"
import { Button, Line } from "./controls"

export function DiscoveryHome({ state, pane }: SearchToolsProps) {
  return <scrollbox ref={state.home.setScroll} flexGrow={1} minHeight={0}>
    <box flexDirection="row" columnGap={3}>
      <box flexDirection="column" flexGrow={1} flexBasis={0} minWidth={0}>
        <For each={state.home.picks()}>{(pick, index) =>
          <box id={`discovery-pick-${index()}`} height={1} flexDirection="row" paddingX={1}
            backgroundColor={state.home.selected() === index() ? colors.selection : colors.background}
            onMouseOver={() => state.home.select(index())} onMouseDown={onLeftClick(() => state.home.open(index()))}>
            <Line width={2} color={colors.accent}>{state.home.selected() === index() ? "›" : " "}</Line>
            <Line grow color={colors.text}>{pick.name}</Line>
            <Show when={pick.count !== undefined}>
              <Show when={pane.showArtist()}><Line width={countBarWidth + 1} color={colors.accent}>{pick.meter}</Line></Show>
              <Line color={colors.muted}>{pick.count}</Line>
            </Show>
          </box>
        }</For>
        <Show when={state.showSearchSettings()}>
          <box flexDirection="row" flexWrap="wrap" columnGap={1} marginTop={state.layout.searchMargin()}>
            <Button label={state.t("Demo library")} action={state.connectDemo} />
            <Button label={state.t("Connect a catalog")} action={state.openConnectCatalog} />
            <Show when={state.showProviderSetup()}>
              <Button label={state.t("Providers")} action={state.openProviders} />
            </Show>
            <Button label={state.languageSwitch()} action={state.toggleLanguage} />
          </box>
        </Show>
      </box>
      <Show when={pane.showSleeve()}>
        <RecordSleeve label={state.home.picks()[state.home.selected()]?.name ?? ""} open={() => state.home.open()} />
      </Show>
    </box>
  </scrollbox>
}
