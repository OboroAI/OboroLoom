import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"

export function ModelRuntime({ state }: StateProps) {
  const { models, setup, t } = state

  return (
    <box
      border
      borderStyle="rounded"
      borderColor={colors.border}
      paddingX={1}
      paddingY={1}
      gap={1}
      flexShrink={0}
    >
      <Line>
        <strong>{t("Audio runtime")}</strong>
      </Line>
      <text fg={colors.muted} wrapMode="word" flexShrink={0}>
        {t(
          "Audio modes need Python dependencies, FFmpeg and downloaded weights. Importing music does not run the models.",
        )}
      </text>
      <For each={models.runtimeRows()}>
        {(row) => (
          <box flexShrink={0}>
            <text fg={colors.text} wrapMode="char" flexShrink={0}>
              {row.label} · {row.value}
            </text>
            <text fg={colors.muted} wrapMode="word" flexShrink={0}>
              {row.description}
            </text>
          </box>
        )}
      </For>
      <Show when={setup.usesModel()}>
        <box flexDirection="row" flexShrink={0}>
          <Button {...models.translatorButton()} hoverable />
        </box>
      </Show>
    </box>
  )
}
