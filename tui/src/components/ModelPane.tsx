import { For, Show } from "solid-js"
import { modelGroups } from "../constants/discovery"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"

export function ModelPane({ state }: StateProps) {
  const { info, setup, t } = state

  return <>
    <For each={modelGroups}>{group => <box>
      <Line><strong>{t(group.title)}</strong></Line>
      <box flexDirection="row" flexWrap="wrap" columnGap={1}>
        <For each={group.choices}>{choice =>
          <Button shortcut={`${setup.activeModel() === choice.id ? "●" : "○"} ${choice.key}`} label={t(choice.label)}
            action={() => setup.selectModel(choice.id)} active={setup.activeModel() === choice.id}
            disabled={!setup.canConfigure() || setup.running("Model")} />
        }</For>
      </box>
    </box>}</For>

    <box>
      <box flexDirection="row" columnGap={1} flexWrap="wrap">
        <Button shortcut="d" label={`${t("Depth")} · ${t(setup.settings().depth)}`} action={setup.cycleDepth} disabled={!setup.canConfigure()} />
        <Button shortcut="e" label={t("Audio runtime")} action={state.openRuntime} disabled={setup.running("Model")} />
      </box>
      <Show when={setup.usesModel()}>
        <box flexDirection="row" flexWrap="wrap" columnGap={1}>
          <Button shortcut="p" label={t("Download weights")} action={setup.downloadWeights} disabled={!setup.canRunJob()} />
          <Button shortcut="v" label={t("Check model")} action={setup.verifyModel} disabled={!setup.canRunJob()} />
          <Button shortcut="t" label={t("Russian weights")} action={setup.downloadTranslator} disabled={!setup.canRunJob()} />
        </box>
      </Show>
      <Show when={setup.running("Model")}>
        <box flexDirection="row"><Button shortcut="Esc" label={t("Cancel")} action={() => setup.cancel("Model")} /></box>
      </Show>
      <Show when={setup.audioMessage()}>{message =>
        <text fg={message().failed ? colors.danger : colors.text}>{t(message().text)}</text>
      }</Show>
      <Show when={setup.error()}>{error => <text fg={colors.danger}>{t(error())}</text>}</Show>
      <Show when={setup.waitingForAudio()}><Line color={colors.muted}>{t("No local audio")}</Line></Show>
    </box>

    <Show when={info.lastRun()}>{run => <box>
      <text fg={colors.text}><strong>{t("Last search")}</strong> · {run().query}</text>
      <Show when={run().normalizedText}>{value => <text fg={colors.muted}>{t("Model input")} · {value()}</text>}</Show>
      <text fg={colors.muted}>{t(run().model)} · {t(run().candidates)} · {t("Audio analyzed")} · {run().analyzed}</text>
      <Show when={run().failed}><text fg={colors.warning}>{t("Audio analysis failures")} · {run().failed}</text></Show>
    </box>}</Show>
  </>
}
