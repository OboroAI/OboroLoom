import { For, Show } from "solid-js"
import { modelChoices } from "../constants/discovery"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Action } from "./controls"

export function ModelPane({ state }: StateProps) {
  const { info, setup } = state

  return (
    <>
      <text fg={colors.text}>
        {state.t("Mode")} · {state.t(setup.modelLabel() ?? "")}
      </text>

      <Show when={info.lastRun()}>
        {(run) => (
          <box marginTop={1}>
            <text fg={colors.muted}>
              {state.t("Last search")} · {run().query}
            </text>
            <Show when={run().normalizedText}>
              {(text) => (
                <text fg={colors.muted}>
                  {state.t("Model input")} · {text()}
                </text>
              )}
            </Show>
            <text fg={colors.muted}>
              {state.t("Search mode")} · {state.t(run().model)}
            </text>
            <text fg={colors.text}>{state.t(run().candidates)}</text>
            <text fg={colors.text}>
              {state.t("Audio analyzed")} · {run().analyzed}
            </text>
            <Show when={run().failed}>
              <text fg={colors.muted}>
                {state.t("Audio analysis failures")} · {run().failed}
              </text>
            </Show>
          </box>
        )}
      </Show>

      <For each={modelChoices}>
        {({ id, key, label }) => (
          <Action
            label={`${key} ${state.t(label)}`}
            action={() => setup.selectModel(id)}
            active={setup.activeModel() === id}
          />
        )}
      </For>
      <Action label={state.t(setup.depthLabel())} action={setup.cycleDepth} />

      <box marginTop={1}>
        <Action label={state.t("e Audio runtime")} action={state.openRuntime} />
        <Show when={setup.usesModel()}>
          <Action
            label={state.t("p Download weights")}
            action={setup.downloadWeights}
          />
          <Action label={state.t("v Check model")} action={setup.verifyModel} />
          <Action
            label={state.t("t Russian weights")}
            action={setup.downloadTranslator}
          />
        </Show>
        <Show when={setup.running("Model")}>
          <Action
            label={state.t("Esc Cancel")}
            action={() => setup.cancel("Model")}
          />
        </Show>
        <Show when={setup.audioMessage()}>
          {(message) => <text fg={colors.text}>{state.t(message())}</text>}
        </Show>
        <Show when={setup.error()}>
          {(error) => <text fg={colors.text}>{error()}</text>}
        </Show>
        <Show when={setup.waitingForAudio()}>
          <text fg={colors.muted}>
            {state.t(
              "Acoustic search uses audio paths from the local catalog.",
            )}
          </text>
        </Show>
        <For each={setup.runtimeRows()}>
          {(row) => (
            <text fg={colors.muted} wrapMode="char">
              {row}
            </text>
          )}
        </For>
      </box>
    </>
  )
}
