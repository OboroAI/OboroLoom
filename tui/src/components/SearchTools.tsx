import { Show } from "solid-js"
import type { StateProps } from "../types/tui"
import { Button } from "./controls"

export function SearchTools({ state }: StateProps) {
  const { actions, t } = state
  const size = state.layout.search

  return (
    <>
      <Show when={state.showLibraryActions()}>
        <Button
          label={t(size.addLabel())}
          paddingX={size.actionPadding()}
          action={state.openAddTrack}
          hoverable
        />
        <Button
          label={t(size.importLabel())}
          paddingX={size.actionPadding()}
          action={() => state.openEditor("import")}
          hoverable
        />
      </Show>
      <Show when={!state.library()}>
        <Show
          when={state.search.pending.Discovery}
          fallback={
            <Show when={state.canResetDiscovery()}>
              <Button
                label={t("Reset")}
                action={() => actions.shortcut("r")}
                hoverable
              />
            </Show>
          }
        >
          <Button
            label={t("Cancel")}
            action={() => state.search.cancel("Discovery")}
            hoverable
          />
        </Show>
      </Show>
    </>
  )
}
