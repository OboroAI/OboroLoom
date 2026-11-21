import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { StateProps } from "../types/tui"
import { Action, Button, Line } from "./controls"
import { TrackDetails } from "./TrackDetails"
import { TrackRow } from "./TrackRow"

export function SearchPane({ state }: StateProps) {
  return <box flexDirection="row" flexGrow={1} minHeight={0}>
    <box flexGrow={1} flexBasis={0} minWidth={0} flexDirection="column" overflow="hidden">
      <box flexDirection="row" height={1} flexShrink={0} marginTop={state.layout.searchMargin()}
        backgroundColor={colors.panel} paddingLeft={1}>
        <Line color={state.editing() ? colors.accent : colors.muted} width={2}>/</Line>
        <input id="search" flexGrow={1} flexBasis={0} minWidth={1} focused={state.editing()}
          value={state.query()} placeholder={state.searchPlaceholder()}
          textColor={colors.text} focusedTextColor={colors.text} placeholderColor={colors.muted}
          backgroundColor={colors.panel} focusedBackgroundColor={colors.panel} cursorColor={colors.accent}
          onMouseDown={onLeftClick(state.focusSearch)}
          onInput={state.setQuery} onSubmit={state.submit} />
        <Button label={state.t(state.layout.searchLabel())} action={state.submitCurrentQuery} />
      </box>

      <box height={1} flexShrink={0} paddingX={1} overflow="hidden">
        <Line color={colors.muted}>{state.tableLabel()}</Line>
      </box>

      <Show when={state.searchTab() === "Discovery"}>
        <box height={1} flexShrink={0} flexDirection="row" paddingX={1}>
          <Button label={state.t("o Options")} action={() => state.actions.openOptions()} />
          <Show when={state.search.pending.Discovery} fallback={
            <Show when={state.search.lastDiscovery() || state.search.views.Discovery.submitted}>
              <Button label={state.t("r Reset")} action={() => state.actions.shortcut("r")} />
            </Show>
          }>
            <Button label={state.t("x Cancel")} action={() => state.search.cancel("Discovery")} />
          </Show>
          <Show when={state.search.lastDiscovery()?.searchId && state.list.chosen()}>
            <Button label={state.t("l Like")} action={() => state.actions.rate("like")} />
          </Show>
        </box>
      </Show>
      <Show when={state.actions.message()}>
        {value => <Line color={colors.muted}>{value()}</Line>}
      </Show>
      <Show when={state.showSearchSettings()}>
        <box height={1} flexShrink={0} flexDirection="row" paddingX={1}>
          <Button label={state.t("Settings")} action={state.openSettings} />
          <Button label={state.languageSwitch()} action={state.toggleLanguage} />
        </box>
      </Show>
      <Show when={state.showProviderSetup()}>
        <box paddingX={1}>
          <Action label={state.t("Providers")} action={state.openProviders} />
        </box>
      </Show>
      <Show when={state.searchTab() === "Library" && state.canAddTrack()}>
        <box height={1} flexShrink={0} flexDirection="row" paddingX={1}>
          <Button label={state.t("a Add track")} action={state.openAddTrack} />
          <Button label={`g ${state.t(state.search.kind())}`} action={state.actions.changeKind} />
          <Show when={state.list.chosen() && state.search.kind() === "track"}>
            <Button label={state.t("s Similar")} action={() => state.actions.similar()} />
            <Button label={state.t("f Fragment")} action={() => state.actions.similar(true)} />
          </Show>
        </box>
      </Show>

      <box id="tracks" ref={state.list.setElement} flexGrow={1} minHeight={0} overflow="hidden"
        onSizeChange={state.list.measure} onMouseScroll={state.list.scroll}>
        <For each={state.list.visibleRows()}>{(track, index) =>
          <TrackRow track={track} active={state.list.isSelected(index())} showDuration={state.layout.showDuration()}
            select={() => state.selectTrack(index())} />
        }</For>
      </box>
    </box>

    <Show when={state.layout.showDetails()}>
      <scrollbox width={29} flexShrink={0} minHeight={0} border={["left"]} borderColor={colors.border}
        paddingX={1} paddingTop={1}>
        <Line color={colors.muted}>{state.t("Track details")}</Line>
        <Show when={state.list.details()} fallback={<text fg={colors.muted}>{state.t("Select a track to see its metadata.")}</text>}>
          {(track) => <TrackDetails track={track()} />}
        </Show>
      </scrollbox>
    </Show>
  </box>
}
