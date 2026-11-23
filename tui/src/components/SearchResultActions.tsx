import { Show } from "solid-js"
import type { StateProps } from "../types/tui"
import { Button } from "./controls"

export function SearchResultActions({ state }: StateProps) {
  const { t, layout, actions } = state

  return (
    <>
      <Show when={state.showDiscoveryActions()}>
        <box height={1} flexShrink={0} flexDirection="row" columnGap={1}>
          <Show
            when={state.search.pending.Discovery}
            fallback={
              <Show when={state.canResetDiscovery()}>
                <Button
                  label={t(layout.discoveryActionLabel("r Reset"))}
                  action={() => actions.shortcut("r")}
                />
              </Show>
            }
          >
            <Button
              label={t(layout.discoveryActionLabel("x Cancel"))}
              action={() => state.search.cancel("Discovery")}
            />
          </Show>
          <Show when={state.canLikeTrack()}>
            <Button
              label={t(layout.discoveryActionLabel("l Like"))}
              action={() => actions.rate("like")}
            />
          </Show>
        </box>
      </Show>

      <Show when={state.showLibraryActions()}>
        <box height={1} flexShrink={0} flexDirection="row">
          <Button
            label={t(layout.libraryActionLabel("a Add track"))}
            action={state.openAddTrack}
          />
          <Button
            label={`g ${t(state.search.kind())}`}
            action={actions.changeKind}
          />
          <Show when={state.canSearchByTrack()}>
            <Button
              label={t(layout.libraryActionLabel("s Similar"))}
              action={() => actions.similar()}
            />
            <Button
              label={t(layout.libraryActionLabel("f Fragment"))}
              action={() => actions.similar(true)}
            />
          </Show>
        </box>
      </Show>
    </>
  )
}
