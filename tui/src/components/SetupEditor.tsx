import { For, Show } from "solid-js"
import { setupLayout } from "../constants/setup"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { SetupEditorProps } from "../types/tui"
import { Button, Line } from "./controls"

export function SetupEditor({ editor, t }: SetupEditorProps) {
  return <box flexGrow={1} flexBasis={0} minHeight={0} paddingX={1} width="100%" maxWidth={setupLayout.contentWidth}>
    <Line><strong>{t(editor.form()?.title ?? "")}</strong></Line>
    <Show when={editor.hint()}>{message => <text fg={colors.muted}>{t(message())}</text>}</Show>
    <scrollbox ref={editor.setScrollbox} maxHeight={editor.form()?.fields.length} flexGrow={1} flexBasis={0} minHeight={1}>
      <For each={editor.form()?.fields}>{({ key, label, example }) =>
        <box id={key} height={1} flexShrink={0} flexDirection="row" onMouseDown={onLeftClick(() => editor.focusField(key))}>
          <Line width={setupLayout.fieldLabelWidth} color={editor.field() === key ? colors.accent : colors.muted}>{t(label)}</Line>
          <input flexGrow={1} flexBasis={0} minWidth={1} focused={editor.field() === key && !editor.busy()}
            value={editor.values[key] ?? ""} placeholder={t(editor.placeholder(key, example))}
            textColor={colors.text} focusedTextColor={colors.text} placeholderColor={colors.muted}
            backgroundColor={colors.panel} focusedBackgroundColor={colors.selection} cursorColor={colors.accent}
            onInput={value => editor.setValue(key, value)} onSubmit={editor.submit} />
        </box>
      }</For>
    </scrollbox>
    <Show when={editor.error()}>{error =>
      <text fg={colors.danger} maxHeight={2} wrapMode="char" flexShrink={0}>{t(error())}</text>
    }</Show>
    <box flexDirection="row" height={1} flexShrink={0}>
      <Button shortcut="↵" label={t(editor.actionLabel() ?? "")} active disabled={editor.busy()} action={editor.submit} />
    </box>
  </box>
}
