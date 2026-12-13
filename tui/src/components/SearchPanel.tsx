import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { CardFrame } from "./CardFrame"
import { Button, Line } from "./controls"
import { SearchBar } from "./SearchBar"
import { SearchTools } from "./SearchTools"
import { SearchResultActions } from "./SearchResultActions"

function SearchFeedback({ state }: StateProps) {
  const { discoveryStart, actions, t } = state
  return (
    <>
      <Show when={discoveryStart.genres().length}>
        <box flexDirection="row" columnGap={1} flexShrink={0}>
          <Line color={colors.muted}>{t("Genre")}</Line>
          <For each={discoveryStart.genres()}>
            {(genre) => (
              <Button
                label={genre}
                action={() => actions.replay({ text: genre })}
                hoverable
              />
            )}
          </For>
        </box>
      </Show>
      <Show when={state.submittedLabel()}>
        {(label) => <Line color={colors.accent}>{label()}</Line>}
      </Show>
      <Show when={state.notice()}>
        {(value) => <Line color={colors.muted}>{value()}</Line>}
      </Show>
      <Show when={state.showConnectCatalog()}>
        <box flexDirection="row">
          <Button
            label={t("Connect catalog")}
            action={state.openConnectCatalog}
            hoverable
          />
        </box>
      </Show>
      <Show when={actions.message()}>
        {(value) => (
          <box flexDirection="row" gap={1} flexShrink={0}>
            <Line color={colors.muted} grow>
              {t(value())}
            </Line>
            <Show when={actions.task()}>
              <Button label={t("Cancel")} action={actions.cancel} hoverable />
            </Show>
          </box>
        )}
      </Show>
    </>
  )
}

export function SearchPanel({ state }: StateProps) {
  const size = state.layout.search
  return (
    <Show
      when={size.framed()}
      fallback={
        <>
          <SearchBar state={state} />
          <box flexDirection="row" flexShrink={0} columnGap={1} flexWrap="wrap">
            <SearchTools state={state} />
            <Show when={!size.sidebar()}>
              <SearchResultActions state={state} />
            </Show>
          </box>
          <SearchFeedback state={state} />
        </>
      }
    >
      <CardFrame
        id="search-panel"
        width={size.cardWidth()}
        title={state.searchTitle()}
        roomy={size.roomy()}
        selected={state.searchSelected()}
        statusLabel={state.discoveryStart.sources()}
        statusColor={colors.muted}
        tools={
          <box flexDirection="row" gap={1}>
            <SearchTools state={state} />
          </box>
        }
      >
        <box marginTop={size.bodyGap()} gap={size.bodyGap()}>
          <SearchBar state={state} />
          <SearchFeedback state={state} />
        </box>
      </CardFrame>
    </Show>
  )
}
