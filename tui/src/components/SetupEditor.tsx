import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import type { SetupEditorProps, SetupFieldProps } from "../types/setup"
import { Button, Line } from "./controls"
import { SetupInput } from "./SetupInput"

export function SetupEditor({ editor, t }: SetupEditorProps) {
  return (
    <box flexGrow={1} minHeight={0} paddingX={1}>
      <Line color={colors.accent}>
        <strong>{t(editor.form()?.title ?? "")}</strong>
      </Line>
      <Show when={editor.hint()}>
        {(message) => <text fg={colors.muted}>{message()}</text>}
      </Show>
      <scrollbox ref={editor.setScrollbox} flexGrow={1} minHeight={0}>
        <For each={editor.form()?.fields}>
          {(field) => <SetupField field={field} editor={editor} t={t} />}
        </For>
      </scrollbox>
      <box flexShrink={0}>
        <Show when={editor.error()}>
          {(error) => (
            <text fg={colors.text} maxHeight={2} wrapMode="char">
              {t(error())}
            </text>
          )}
        </Show>
        <box flexDirection="row" height={1}>
          <Button
            label={t(editor.actionLabel() ?? "")}
            action={editor.submit}
          />
        </box>
      </box>
    </box>
  )
}

function SetupField({ field, editor, t }: SetupFieldProps) {
  return (
    <box id={field.key} height={1} flexDirection="row">
      <Line
        width={12}
        color={editor.field() === field.key ? colors.accent : colors.muted}
      >
        {t(field.label)}
      </Line>
      <SetupInput field={field} editor={editor} t={t} />
    </box>
  )
}
