import { For, Show } from "solid-js"
import { setupLayout } from "../constants/setup"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"

export function ProvidersPane({ state }: StateProps) {
  const { info, setup, t } = state
  const compact = () => state.layout.width() < setupLayout.shortTestWidth
  const nameWidth = () => compact() ? undefined : setupLayout.sourceNameWidth

  return <scrollbox focusable focused flexGrow={1} minHeight={0} paddingX={1} paddingTop={state.layout.infoPadding()}>
    <box width="100%" maxWidth={setupLayout.contentWidth} alignSelf="flex-start" gap={1}>
      <box>
        <box flexDirection="row" columnGap={1} flexWrap="wrap">
          <Line width={nameWidth()}><strong>ListenBrainz</strong></Line>
          <Button shortcut="l" label={t(setup.onlineEnabled() ? "On" : "Off")} active={setup.onlineEnabled()}
            action={setup.toggleProvider} disabled={!setup.canConfigure()} />
          <Show when={setup.running("Providers")} fallback={
            <Button shortcut="t" label={t(compact() ? "Test" : "Test connection")} action={setup.testProvider} disabled={!setup.canRunJob()} />
          }>
            <Button shortcut="Esc" label={t("Cancel")} action={() => setup.cancel("Providers")} />
          </Show>
        </box>
        <box flexDirection="row" columnGap={1} flexWrap="wrap">
          <Line width={nameWidth()}><strong>{t("Local tracks")}</strong></Line>
          <Line color={colors.muted}>{compact() ? t("On") : `   ${t("On")}`}</Line>
        </box>
        <For each={setup.providers()}>{source =>
          <box flexDirection="row" flexWrap="wrap" columnGap={1}>
            <Line width={nameWidth()}><strong>{source.name}</strong></Line>
            <Line color={colors.muted}>{t(source.role ?? "")}</Line>
          </box>
        }</For>
      </box>
      <box flexDirection="row" flexWrap="wrap" columnGap={1}>
        <Button shortcut="c" label={t("Configuration")} action={() => state.commands("Providers", "c")} />
        <Button shortcut="v" label={t("Test source")} action={() => state.commands("Providers", "v")} disabled={!setup.canRunJob()} />
      </box>
      <Show when={setup.providerMessage()}>{message =>
        <text fg={message().failed ? colors.danger : colors.text} wrapMode="word">{t(message().text)}</text>
      }</Show>
      <Show when={setup.providerError() || setup.error()}>{error =>
        <text fg={colors.danger} wrapMode="word">{t(error())}</text>
      }</Show>
      <Show when={info.providersUsed()}>{names =>
        <text fg={colors.muted}>{t("Used in last search")} · {names()}</text>
      }</Show>
    </box>
  </scrollbox>
}
