import { Show } from "solid-js"
import { colors } from "../constants/tui"
import type { SearchToolsProps } from "../types/music-view"
import { Button, Line } from "./controls"

export function SearchTools({ state, pane }: SearchToolsProps) {
  return <box flexShrink={0} flexDirection={pane.stackTools() ? "column" : "row"}>
    <Line grow={!pane.stackTools()} color={colors.muted}>{pane.heading()}</Line>
    <box height={1} flexDirection="row" columnGap={1} flexShrink={0}>
      <Show when={pane.discovery()} fallback={
        <>
          <Button shortcut="g" label={state.t(state.search.kind())} action={state.actions.changeKind} />
          <Show when={state.canAddTrack()}>
            <Button shortcut="a" label={state.t("Add")} action={state.openAddTrack} />
          </Show>
        </>
      }>
        <Show when={state.search.pending.Discovery} fallback={
          <Show when={pane.canReset()}>
            <Button shortcut="r" label={state.t("Reset")} action={() => state.actions.shortcut("r")} />
          </Show>
        }>
          <Button shortcut="x" label={state.t("Cancel")} action={() => state.search.cancel("Discovery")} />
        </Show>
        <Button shortcut="o" label={pane.stackTools() && (pane.canReset() || state.search.pending.Discovery)
          ? "≡" : state.t("Options")} action={() => state.actions.openOptions()} />
      </Show>
    </box>
  </box>
}
