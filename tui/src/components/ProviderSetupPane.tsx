import { For, Show } from "solid-js"
import { colors, layout as limits } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"
import { ProviderDialog } from "./ProviderDialog"
import { SetupInput } from "./SetupInput"

export function ProviderSetupPane({ state }: StateProps) {
  const { setupEditor: editor, layout, providerSetup, t } = state
  const roomy = layout.roomyProviderSetup

  return (
    <ProviderDialog state={state} title={t(editor.form()?.title ?? "")}>
      <Show when={providerSetup.hint()}>
        {(guidance) => (
          <text
            fg={colors.muted}
            flexShrink={0}
            wrapMode="word"
            maxHeight={limits.providerSetupHintRows}
          >
            {t(guidance())}
          </text>
        )}
      </Show>
      <scrollbox
        ref={editor.setScrollbox}
        height={providerSetup.fieldHeight()}
        flexShrink={1}
        minHeight={1}
      >
        <box gap={roomy() ? 1 : 0}>
          <For each={providerSetup.fields()}>
            {(field) => (
              <box
                id={field.key}
                flexDirection={roomy() ? "column" : "row"}
                gap={roomy() ? 0 : 1}
              >
                <box
                  flexDirection="row"
                  width={roomy() ? undefined : 14}
                  gap={1}
                >
                  <Line
                    grow
                    color={
                      editor.field() === field.key ? colors.accent : colors.text
                    }
                  >
                    {t(field.label)}
                  </Line>
                  <Show when={roomy() && field.optional}>
                    <Line color={colors.muted}>{t("Optional")}</Line>
                  </Show>
                </box>
                <SetupInput
                  field={field}
                  editor={editor}
                  t={t}
                  roomy={roomy()}
                />
              </box>
            )}
          </For>
        </box>
      </scrollbox>
      <Show when={editor.error()}>
        {(error) => (
          <text fg={colors.error} flexShrink={0} maxHeight={2} wrapMode="word">
            {t(error())}
          </text>
        )}
      </Show>
      <box
        flexDirection="row"
        flexWrap="wrap"
        columnGap={1}
        flexShrink={0}
        justifyContent="flex-end"
      >
        <Button
          label={providerSetup.actionLabel()}
          action={editor.submit}
          active={editor.focusedAction() !== "cancel"}
          disabled={editor.busy()}
          hoverable
        />
        <Button
          label={t("Cancel")}
          action={editor.close}
          active={editor.focusedAction() === "cancel"}
          disabled={editor.busy()}
          hoverable
        />
      </box>
    </ProviderDialog>
  )
}
