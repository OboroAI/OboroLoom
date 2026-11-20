import { Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Action } from "./controls"

export function ProvidersPane({ state }: StateProps) {
  const { info, setup } = state

  return <>
    <text fg={colors.text}>ListenBrainz · {setup.onlineEnabled() ? "Enabled" : "Off"}</text>
    <text fg={colors.muted}>Online genre discovery · No account required</text>
    <Action label={setup.providerToggleLabel()} action={setup.toggleProvider} />
    <Action label="t Test connection" action={setup.testProvider} />
    <Show when={setup.running("Providers")}>
      <Action label="Esc Cancel test" action={() => setup.cancel("Providers")} />
    </Show>
    <Show when={setup.providerMessage()}>{(message) => <text fg={colors.text}>{message()}</text>}</Show>
    <Show when={setup.error()}>{(error) => <text fg={colors.text}>{error()}</text>}</Show>

    <box marginTop={1}>
      <text fg={colors.text}>Local tracks · {info.catalogStatus()}</text>
      <Show when={info.catalogError()}>{(error) => <text fg={colors.muted}>{error()}</text>}</Show>
      <Action label="6 Catalog settings" action={state.openSettings} />
    </box>

    <Show when={info.providersUsed()}>
      {(names) => <text fg={colors.muted}>Used in last search · {names()}</text>}
    </Show>
  </>
}
