import { Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { ModalLayer } from "./ModalLayer"
import { ProviderDialog } from "./ProviderDialog"
import { Button } from "./controls"

export function ModelRemovalModal({ state }: StateProps) {
  const { removal } = state.models

  return (
    <ModalLayer>
      <ProviderDialog state={state} title={state.t("Remove model?")}>
        <scrollbox
          height={state.layout.modelRemovalBodyHeight()}
          minHeight={1}
          flexShrink={1}
          focused
        >
          <box gap={1}>
            <text fg={colors.text} wrapMode="word" flexShrink={0}>
              <strong>{removal.title()}</strong>
            </text>
            <text fg={colors.muted} wrapMode="word" flexShrink={0}>
              {state.t(
                "Downloaded weights will be removed. You can download them again.",
              )}
            </text>
            <Show when={removal.affected()}>
              <text fg={colors.warning} wrapMode="word" flexShrink={0}>
                {state.t("Also affected")} · {removal.affected()}
              </text>
            </Show>
          </box>
        </scrollbox>
        <box
          flexDirection="row"
          justifyContent="flex-end"
          flexWrap="wrap"
          columnGap={1}
          flexShrink={0}
        >
          <Button
            label={state.t("Cancel")}
            action={removal.cancel}
            active={!removal.confirmFocused()}
            hoverable
          />
          <box id="confirm-model-removal">
            <Button
              label={state.t("Delete")}
              action={removal.confirm}
              active={removal.confirmFocused()}
              disabled={!removal.canConfirm()}
              tone="danger"
              hoverable
            />
          </box>
        </box>
      </ProviderDialog>
    </ModalLayer>
  )
}
