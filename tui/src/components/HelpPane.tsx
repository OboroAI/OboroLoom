import { For } from "solid-js"
import { colors } from "../constants/tui"
import { navigationKeys, tabKeys } from "../constants/shortcuts"
import type { ShortcutGroupProps, StateProps } from "../types/tui"
import { Line } from "./controls"

function ShortcutGroup(props: ShortcutGroupProps) {
  return <box flexBasis={props.columns ? 0 : undefined} flexGrow={props.columns ? 1 : 0} minWidth={0}>
    <Line color={colors.text}><strong>{props.title}</strong></Line>
    <For each={props.rows}>{([key, label]) =>
      <box flexDirection="row" minHeight={1}>
        <Line width={11} color={colors.accent}>{key}</Line>
        <text flexGrow={1} flexBasis={0} minWidth={1} fg={colors.muted} wrapMode="word">{props.t(label)}</text>
      </box>
    }</For>
  </box>
}

export function HelpPane({ state }: StateProps) {
  return <scrollbox flexGrow={1} minHeight={0} paddingX={1} focusable focused>
    <box marginTop={state.layout.infoPadding()} marginBottom={1}>
      <Line color={colors.accent}><strong>{state.t("Keyboard shortcuts")}</strong></Line>
    </box>
    <box flexDirection={state.layout.helpColumns() ? "row" : "column"} gap={1}>
      <ShortcutGroup title={state.t(state.tab())} rows={tabKeys[state.tab()]} t={state.t} columns={state.layout.helpColumns()} />
      <ShortcutGroup title={state.t("Navigation")} rows={navigationKeys} t={state.t} columns={state.layout.helpColumns()} />
    </box>
  </scrollbox>
}
