import { For, Show } from "solid-js"
import { version } from "../constants/app"
import { discoveryToggles } from "../constants/discovery"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button } from "./controls"

export function SettingsPane({ state }: StateProps) {
  const { info } = state

  return (
    <>
      <text fg={colors.text}>
        {state.t("Catalog")} · {state.t(info.catalogStatus())}
      </text>
      <Show when={info.catalogError()}>
        {(error) => <text fg={colors.muted}>{error()}</text>}
      </Show>
      <Show when={state.catalogActionError() ?? info.settingsError()}>
        {(error) => <text fg={colors.muted}>{error()}</text>}
      </Show>
      <Show when={!state.reloading()}>
        <box flexDirection="row" height={1}>
          <Button
            label={state.t("c Connect catalog")}
            action={state.openConnectCatalog}
          />
        </box>
      </Show>
      <Show when={state.canAddTrack()}>
        <box flexDirection="row" height={1}>
          <Button label={state.t("a Add track")} action={state.openAddTrack} />
        </box>
      </Show>
      <box flexDirection="row" flexWrap="wrap">
        <Button label={state.t("Demo library")} action={state.connectDemo} />
        <Button
          label={state.t("Import folder")}
          action={() => state.openEditor("import")}
        />
        <Button
          label={state.t("Build audio index")}
          action={state.actions.index}
        />
      </box>
      <box flexDirection="row" flexWrap="wrap">
        <For each={discoveryToggles}>
          {({ key, label }) => (
            <Button
              label={state.t(label)}
              active={state.setup.settings()[key]}
              action={() => state.setup.togglePreference(key)}
            />
          )}
        </For>
      </box>
      <box flexDirection="row">
        <Button
          label={state.languageLabel()}
          action={state.toggleLanguage}
          disabled={!state.setup.canConfigure()}
        />
      </box>
      <Show when={state.actions.message()}>
        {(value) => <text fg={colors.muted}>{value()}</text>}
      </Show>
      <Show when={state.showDefaultCatalogAction()}>
        <box flexDirection="row" height={1}>
          <Button
            label={state.t("d Use default")}
            action={state.resetCatalog}
          />
        </box>
      </Show>
      <text fg={colors.text} wrapMode="char">
        {info.catalogPath()}
      </text>
      <text fg={colors.muted}>
        {state.t("Source")} · {info.catalogSource()}
      </text>
      <text fg={colors.muted}>TUI · {version}</text>
    </>
  )
}
