import { For, Show } from "solid-js"
import { colors, layout } from "../constants/tui"
import type { SettingsCardViewProps } from "../types/tui"
import { CardFrame } from "./CardFrame"
import { Button } from "./controls"

export function SettingsCard(props: SettingsCardViewProps) {
  return (
    <CardFrame {...props}>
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
        <Show when={props.trailingAction}>
          {(action) => (
            <box flexGrow={1} flexDirection="row" justifyContent="flex-end">
              <Button {...action()} hoverable />
            </box>
          )}
        </Show>
      </box>
    </CardFrame>
  )
}
