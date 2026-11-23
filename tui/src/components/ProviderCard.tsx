import { For, Show } from "solid-js"
import { colors, layout } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { ProviderCardViewProps } from "../types/tui"
import { Button, Line } from "./controls"

export function ProviderCard(props: ProviderCardViewProps) {
  return (
    <box
      id={props.id}
      flexDirection="column"
      width={props.width}
      flexShrink={0}
      minWidth={0}
      paddingX={props.roomy ? 2 : 1}
      paddingY={props.roomy ? 1 : 0}
      border
      borderStyle="rounded"
      borderColor={props.selected ? colors.accent : colors.border}
      onMouseDown={onLeftClick(() => props.select())}
    >
      <box
        flexDirection="row"
        flexWrap="wrap"
        justifyContent="space-between"
        columnGap={1}
      >
        <Line>
          <strong>{props.title}</strong>
        </Line>
        <box flexDirection="row" gap={1} flexShrink={0}>
          <box paddingX={1} backgroundColor={colors.panel}>
            <Line color={props.enabled ? colors.accent : colors.muted}>
              {props.statusLabel}
            </Line>
          </box>
          <Line color={props.healthColor}>●</Line>
        </box>
      </box>
      <Show when={props.roomy}>
        <text
          fg={colors.muted}
          wrapMode="word"
          flexShrink={0}
          marginTop={layout.providerDescriptionGap}
        >
          {props.description}
        </text>
      </Show>
      <Show when={props.saveError}>
        {(error) => (
          <text fg={colors.error} wrapMode="word" flexShrink={0}>
            {error()}
          </text>
        )}
      </Show>
      <box flexGrow={1} minHeight={props.roomy ? 1 : 0} />
      <box
        flexDirection="row"
        flexWrap="wrap"
        columnGap={1}
        rowGap={layout.providerActionRowGap}
        flexShrink={0}
      >
        <For each={props.actions}>
          {(action) => <Button {...action} hoverable />}
        </For>
      </box>
    </box>
  )
}
