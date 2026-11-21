import { Match, Show, Switch } from "solid-js"
import { version } from "../../package.json"
import { colors } from "../constants/tui"
import type { InfoPaneProps } from "../types/tui"
import { Button, Line } from "./controls"
import { MemoryPane } from "./MemoryPane"
import { ModelPane } from "./ModelPane"

export function InfoPane({ state, tab }: InfoPaneProps) {
  const { info, layout } = state

  return <box flexGrow={1} minHeight={0} paddingX={1} paddingTop={layout.infoPadding()}>
    <box height={1} flexShrink={0} flexDirection="row">
      <Line color={colors.accent} grow><strong>{state.t(tab)}</strong></Line>
      <Show when={tab === "Settings" && !state.reloading()}>
        <Button label={state.t(layout.reloadLabel())} action={state.reloadCatalog} />
      </Show>
    </box>

    <Show when={tab === "Memory"} fallback={<scrollbox focusable focused flexGrow={1} minHeight={0}>
      <Switch>
        <Match when={tab === "Model"}>
          <ModelPane state={state} />
        </Match>

        <Match when={tab === "Settings"}>
          <text fg={colors.text}>{state.t("Catalog")} · {state.t(info.catalogStatus())}</text>
          <Show when={info.catalogError()}>
            {(error) => <text fg={colors.muted}>{error()}</text>}
          </Show>
          <Show when={state.catalogActionError() ?? info.settingsError()}>
            {(error) => <text fg={colors.muted}>{error()}</text>}
          </Show>
          <Show when={!state.reloading()}>
            <box flexDirection="row" height={1}>
              <Button label={state.t("c Connect catalog")} action={state.openConnectCatalog} />
            </box>
          </Show>
          <Show when={state.canAddTrack()}>
            <box flexDirection="row" height={1}>
              <Button label={state.t("a Add track")} action={state.openAddTrack} />
            </box>
          </Show>
          <box flexDirection="row" flexWrap="wrap">
            <Button label={state.t("Demo library")} action={state.connectDemo} />
            <Button label={state.t("Import folder")} action={() => state.openEditor("import")} />
            <Button label={state.t("Build audio index")} action={state.actions.index} />
          </box>
          <box flexDirection="row" flexWrap="wrap">
            <Button label={state.t("Hide seen")} active={state.setup.settings().hideSeen} action={() => state.setup.configure({hideSeen: !state.setup.settings().hideSeen})} />
            <Button label={state.t("External only")} active={state.setup.settings().hideLibrary} action={() => state.setup.configure({hideLibrary: !state.setup.settings().hideLibrary})} />
            <Button label={state.t("Hide known")} active={state.setup.settings().hideKnown} action={() => state.setup.configure({hideKnown: !state.setup.settings().hideKnown})} />
          </box>
          <box flexDirection="row">
            <Button label={state.languageLabel()} action={state.toggleLanguage} disabled={!state.setup.canConfigure()} />
          </box>
          <Show when={state.actions.message()}>{value => <text fg={colors.muted}>{value()}</text>}</Show>
          <Show when={state.showDefaultCatalogAction()}>
            <box flexDirection="row" height={1}>
              <Button label={state.t("d Use default")} action={state.resetCatalog} />
            </box>
          </Show>
          <text fg={colors.text} wrapMode="char">{info.catalogPath()}</text>
          <text fg={colors.muted}>{state.t("Source")} · {info.catalogSource()}</text>
          <text fg={colors.muted}>TUI · {version}</text>
        </Match>
      </Switch>
    </scrollbox>}>
      <MemoryPane state={state} />
    </Show>
  </box>
}
