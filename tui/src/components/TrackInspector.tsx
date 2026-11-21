import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button } from "./controls"
import { TrackDetails } from "./TrackDetails"

export function TrackInspector({ state }: StateProps) {
  return <box flexShrink={0}>
    <Show when={state.list.details()}>{track =>
      <TrackDetails track={track()} t={state.t} />
    }</Show>
    <box flexDirection="row" flexWrap="wrap" columnGap={1} marginTop={1} flexShrink={0}>
      <For each={state.actions.trackCommands()}>{command =>
        <Button shortcut={command.key} label={state.t(command.label)} action={command.run} />
      }</For>
    </box>
    <Show when={state.overlay() === "track" && state.actions.message()}>
      <text fg={colors.muted} wrapMode="word">{state.t(state.actions.message())}</text>
    </Show>
    <Show when={state.overlay() === "track" && state.actions.task()}>
      <box flexDirection="row"><Button label={state.t("Stop")} action={state.actions.cancel} /></box>
    </Show>
  </box>
}
