import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Action, Line } from "./controls"
import { MemoryListRow } from "./MemoryListRow"

export function MemoryPane({ state }: StateProps) {
  const { memory, t } = state

  return <box flexGrow={1} minHeight={0}>
    <scrollbox ref={memory.setScroll} onSizeChange={memory.reveal} flexGrow={1} minHeight={0}>
      <Show when={memory.sections().length} fallback={
        <Show when={!state.search.memoryNotice()}>
          <Line color={colors.muted}>{t("No saved music yet")}</Line>
          <Action shortcut="/" label={t("Find music")} action={state.focusSearch} />
        </Show>
      }>
        <For each={memory.sections()}>{(section, index) =>
          <box flexShrink={0} marginTop={index() === 0 ? 0 : 1}>
            <box height={1} paddingLeft={1}>
              <Line color={colors.muted}><strong>{t(section.label)}</strong>{"  "}{section.rows.length}</Line>
            </box>
            <For each={section.rows}>{row =>
              <MemoryListRow row={row} t={t} active={memory.isSelected(row.id)} select={() => memory.select(row.id)} />
            }</For>
          </box>
        }</For>
      </Show>
    </scrollbox>
    <Show when={state.actions.message()}>{value => <Line color={colors.muted}>{t(value())}</Line>}</Show>
    <Show when={state.search.memoryNotice()}>{value => <text flexShrink={0} fg={colors.danger}>{t(value())}</text>}</Show>
  </box>
}
