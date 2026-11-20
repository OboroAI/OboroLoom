import { Show } from "solid-js"
import { colors, layout as layoutLimits } from "../constants/tui"
import type { ProviderCardProps, StateProps } from "../types/tui"
import { Button, Line } from "./controls"

function ProviderCard(props: ProviderCardProps) {
  return (
    <box
      flexDirection="column"
      flexGrow={props.columns ? 1 : 0}
      flexBasis={props.columns ? 0 : undefined}
      flexShrink={0}
      minWidth={0}
      paddingX={1}
      border
      borderStyle="rounded"
      borderColor={colors.border}
    >
      <box flexDirection="row" flexWrap="wrap" justifyContent="space-between" columnGap={1}>
        <Line><strong>{props.title}</strong></Line>
        <box paddingX={1} backgroundColor={colors.panel} flexShrink={0}>
          <Line color={props.enabled ? colors.accent : colors.muted}>{props.enabled ? "On" : "Off"}</Line>
        </box>
      </box>
      <text fg={colors.muted} wrapMode="word">{props.description}</text>
      {props.children}
    </box>
  )
}

export function ProvidersPane({ state }: StateProps) {
  const { info, layout, setup } = state

  return (
    <scrollbox focusable focused flexGrow={1} minHeight={0} paddingX={1} paddingTop={layout.infoPadding()}>
      <box width="100%" maxWidth={layoutLimits.providerContentWidth} alignSelf="flex-start" flexDirection="column" gap={1}>
        <box flexDirection="column">
          <Line color={colors.accent}><strong>Providers</strong></Line>
          <text fg={colors.muted} wrapMode="word">Manage sources for Discovery.</text>
        </box>
        <box flexDirection={layout.providerColumns() ? "row" : "column"} gap={1}>
          <ProviderCard
            columns={layout.providerColumns()}
            title="ListenBrainz"
            description="Discover music by genre."
            enabled={setup.onlineEnabled()}
          >
            <box flexDirection="row" flexWrap="wrap" columnGap={1} marginTop={1}>
              <Button label={setup.providerToggleLabel()} action={setup.toggleProvider}
                active={!setup.onlineEnabled()} disabled={!setup.canConfigure()} />
              <Show when={setup.running("Providers")} fallback={
                <Button label={layout.providerTestLabel()} action={setup.testProvider} disabled={!setup.canRunJob()} />
              }>
                <Button label="Cancel test" action={() => setup.cancel("Providers")} />
              </Show>
            </box>
            <Show when={setup.providerMessage()}>
              {(message) => <text marginTop={1} fg={colors.text} wrapMode="word">{message()}</text>}
            </Show>
            <Show when={setup.error()}>
              {(error) => <text fg={colors.text} wrapMode="word">{error()}</text>}
            </Show>
          </ProviderCard>
          <ProviderCard
            columns={layout.providerColumns()}
            title="Local tracks"
            description="Searches tracks you add to your local catalog."
            enabled
          />
        </box>
        <Show when={info.providersUsed()}>
          {(names) => <text fg={colors.muted} wrapMode="word">Used in last search · {names()}</text>}
        </Show>
      </box>
    </scrollbox>
  )
}
