import { For, Show } from "solid-js"
import { version } from "../../package.json"
import { discoveryFilters } from "../constants/setup"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"

export function SettingsPane({ state }: StateProps) {
  const { info, setup, t } = state

  return <>
    <box>
      <text fg={colors.text}><strong>{t("Catalog")}</strong> · {t(info.catalogStatus())}</text>
      <box flexDirection="row" flexWrap="wrap" columnGap={1}>
        <Button shortcut="c" label={t("Connect")} action={state.openConnectCatalog} disabled={state.reloading()} />
        <Button shortcut="r" label={t("Reload")} action={state.reloadCatalog} disabled={state.reloading()} />
        <Show when={state.showDefaultCatalogAction()}>
          <Button shortcut="d" label={t("Use default")} action={state.resetCatalog} />
        </Show>
      </box>
      <Show when={info.catalogError()}>{error => <text fg={colors.danger}>{t(error())}</text>}</Show>
      <Show when={state.catalogActionError() ?? info.settingsError() ?? setup.error()}>{error =>
        <text fg={colors.danger}>{t(error())}</text>
      }</Show>
    </box>
    <box>
      <Line><strong>{t("Library")}</strong></Line>
      <box flexDirection="row" flexWrap="wrap" columnGap={1}>
        <Show when={state.canAddTrack()}><Button shortcut="a" label={t("Add track")} action={state.openAddTrack} /></Show>
        <Button shortcut="i" label={t("Import folder")} action={() => state.commands("Settings", "i")} />
        <Button shortcut="m" label={t("Demo library")} action={state.connectDemo} disabled={state.reloading()} />
        <Button shortcut="b" label={t("Audio index")} action={state.actions.index} />
      </box>
      <Show when={state.actions.message()}>{value => <text fg={colors.muted}>{t(value())}</text>}</Show>
    </box>
    <box>
      <Line><strong>{t("Search filters")}</strong></Line>
      <box flexDirection="row" flexWrap="wrap" columnGap={1}>
        <For each={discoveryFilters}>{filter =>
          <Button shortcut={`${setup.settings()[filter.setting] ? "[x]" : "[ ]"} ${filter.key}`} label={t(filter.label)}
            active={setup.settings()[filter.setting]} disabled={!setup.canConfigure()} action={() => state.commands("Settings", filter.key)} />
        }</For>
      </box>
    </box>
    <box flexDirection="row">
      <Button shortcut="l" label={`${t("Language")} · ${setup.settings().language === "ru" ? "RU" : "EN"}`}
        disabled={!setup.canConfigure()} action={state.toggleLanguage} />
    </box>
    <box>
      <text fg={colors.muted} wrapMode="char">{info.catalogPath()}</text>
      <text fg={colors.muted}>{t("Source")} · {t(info.catalogSource())}   TUI · {version}</text>
    </box>
  </>
}
