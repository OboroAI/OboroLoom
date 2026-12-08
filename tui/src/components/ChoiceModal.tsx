import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import type { ChoiceModalProps } from "../types/choice-picker"
import { ModalLayer } from "./ModalLayer"
import { ProviderDialog } from "./ProviderDialog"
import { Button } from "./controls"

export function ChoiceModal({ state, title, picker }: ChoiceModalProps) {
  return (
    <ModalLayer>
      <ProviderDialog state={state} title={title}>
        <scrollbox
          ref={picker.setScroll}
          height={picker.bodyHeight()}
          minHeight={1}
          flexShrink={1}
        >
          <box
            onSizeChange={picker.measureContent}
            gap={picker.roomy() ? 1 : 0}
            flexShrink={0}
            paddingRight={1}
          >
            <For each={picker.options()}>
              {(option) => (
                <box id={`choice-option-${option.id}`} flexShrink={0}>
                  <Button
                    {...option.button}
                    description={option.description}
                    paddingX={2}
                    paddingY={picker.roomy() ? 1 : 0}
                  />
                </box>
              )}
            </For>
          </box>
        </scrollbox>
        <Show when={picker.error()}>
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
            action={picker.close}
            active={picker.closeFocused()}
            hoverable
          />
        </box>
      </ProviderDialog>
    </ModalLayer>
  )
}
