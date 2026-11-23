import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { ModalLayer } from "./ModalLayer"
import { ProviderDialog } from "./ProviderDialog"
import { Button } from "./controls"

export function ModeModal({ state }: StateProps) {
  return (
    <ModalLayer>
      <ProviderDialog state={state} title={state.t("Select Mode")}>
        <scrollbox
          ref={state.modePicker.setScroll}
          height={state.modePicker.bodyHeight()}
          minHeight={1}
          flexShrink={1}
        >
          <For each={state.modePicker.options()}>
            {(option) => (
              <box id={`mode-option-${option.id}`} height={1} flexShrink={0}>
                <Button {...option.button} />
              </box>
            )}
          </For>
        </scrollbox>
        <Show when={state.setup.error()}>
          {(error) => (
            <text
              fg={colors.error}
              wrapMode="word"
              maxHeight={2}
              flexShrink={0}
            >
              {state.t(error())}
            </text>
          )}
        </Show>
        <box flexDirection="row" justifyContent="flex-end" flexShrink={0}>
          <Button
            label={state.t("Close")}
            action={state.closeModes}
            active={state.modePicker.closeFocused()}
            hoverable
          />
        </box>
      </ProviderDialog>
    </ModalLayer>
  )
}
