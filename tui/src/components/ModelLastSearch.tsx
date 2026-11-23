import { Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"

export function ModelLastSearch({ state }: StateProps) {
  const { info, t } = state

  return (
    <Show when={info.lastRun()}>
      {(run) => (
        <box flexShrink={0}>
          <text fg={colors.muted} wrapMode="word">
            {t("Last search")} · {run().query}
          </text>
          <Show when={run().normalizedText}>
            {(text) => (
              <text fg={colors.muted} wrapMode="word">
                {t("Model input")} · {text()}
              </text>
            )}
          </Show>
          <text fg={colors.muted} wrapMode="word">
            {t("Search mode")} · {t(run().model)}
          </text>
          <text fg={colors.text}>{t(run().candidates)}</text>
          <text fg={colors.text}>
            {t("Audio analyzed")} · {run().analyzed}
          </text>
          <Show when={run().failed}>
            <text fg={colors.muted}>
              {t("Audio analysis failures")} · {run().failed}
            </text>
          </Show>
        </box>
      )}
    </Show>
  )
}
