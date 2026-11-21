import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { SetupEditorProps } from "../types/tui"
import { Button, Line } from "./controls"

export function SetupEditor({ editor, t }: SetupEditorProps) {
  return <box flexGrow={1} minHeight={0} paddingX={1}>
    <Line color={colors.accent}><strong>{t(editor.form()?.title ?? "")}</strong></Line>
    <Show when={editor.hint()}>{message => <text fg={colors.muted}>{message()}</text>}</Show>
    <scrollbox ref={editor.setScrollbox} flexGrow={1} minHeight={0}>
      <For each={editor.form()?.fields}>{({ key, label, example }) =>
        <box id={key} height={1} flexDirection="row">
          <Line width={12} color={editor.field() === key ? colors.accent : colors.muted}>{t(label)}</Line>
          <input flexGrow={1} flexBasis={0} minWidth={1} focused={editor.field() === key && !editor.busy()}
            value={editor.values[key] ?? ""} placeholder={t(example)}
            textColor={colors.text} focusedTextColor={colors.text} placeholderColor={colors.muted}
            backgroundColor={colors.panel} focusedBackgroundColor={colors.panel} cursorColor={colors.accent}
            onMouseDown={onLeftClick(() => editor.focusField(key))}
            onInput={(value) => editor.setValue(key, value)} onSubmit={editor.submit} />
        </box>
      }</For>
    </scrollbox>
    <box flexShrink={0}>
      <Show when={editor.error()}>
        {(error) => <text fg={colors.text} maxHeight={2} wrapMode="char">{t(error())}</text>}
      </Show>
      <box flexDirection="row" height={1}>
        <Button label={t(editor.actionLabel() ?? "")} action={editor.submit} />
      </box>
    </box>
  </box>
}
