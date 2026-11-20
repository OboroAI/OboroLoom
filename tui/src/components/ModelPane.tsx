import { For, Show } from "solid-js"
import { modelChoices } from "../constants/discovery"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Action } from "./controls"

export function ModelPane({ state }: StateProps) {
  const { info, setup } = state

  return <>
    <text fg={colors.text}>Mode · {setup.modelLabel()}</text>
    <For each={modelChoices}>{({ id, key, label }) =>
      <Action label={`${key} ${label}`} action={() => setup.selectModel(id)} active={setup.activeModel() === id} />
    }</For>
    <Action label={setup.depthLabel()} action={setup.cycleDepth} />

    <Show when={info.lastRun()}>
      {(run) => <box marginTop={1}>
        <text fg={colors.muted}>Last search · {run().query}</text>
        <text fg={colors.muted}>Search mode · {run().model}</text>
        <text fg={colors.text}>{run().candidates}</text>
        <text fg={colors.text}>Audio analyzed · {run().analyzed}</text>
        <Show when={run().failed}>
          <text fg={colors.muted}>Audio analysis failures · {run().failed}</text>
        </Show>
      </box>}
    </Show>

    <box marginTop={1}>
      <Action label="e Audio runtime" action={state.openRuntime} />
      <Show when={setup.usesModel()}>
        <Action label="p Download weights" action={setup.downloadWeights} />
        <Action label="v Check model" action={setup.verifyModel} />
        <Action label="t Russian weights" action={setup.downloadTranslator} />
      </Show>
      <Show when={setup.running("Model")}>
        <Action label="Esc Cancel" action={() => setup.cancel("Model")} />
      </Show>
      <Show when={setup.audioMessage()}>{(message) => <text fg={colors.text}>{message()}</text>}</Show>
      <Show when={setup.error()}>{(error) => <text fg={colors.text}>{error()}</text>}</Show>
      <Show when={setup.waitingForAudio()}>
        <text fg={colors.muted}>Acoustic search uses audio paths from the local catalog.</text>
      </Show>
      <For each={setup.runtimeRows()}>{(row) => <text fg={colors.muted} wrapMode="char">{row}</text>}</For>
    </box>

  </>
}
