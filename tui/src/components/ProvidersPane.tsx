import { For, Show } from "solid-js"
import { colors, layout as layoutLimits } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Line } from "./controls"
import { ProviderCard } from "./ProviderCard"

export function ProvidersPane({ state }: StateProps) {
  const { info, layout, providers, t } = state

  return (
    <box
      flexGrow={1}
      minHeight={0}
      paddingX={1}
      paddingTop={layout.infoPadding()}
      gap={layout.infoPadding()}
    >
      <Show when={providers.error()}>
        {(error) => (
          <text fg={colors.text} flexShrink={0} maxHeight={2} wrapMode="word">
            {t(error())}
          </text>
        )}
      </Show>
      <Show when={info.providersUsed()}>
        {(names) => (
          <Line color={colors.muted}>
            {t("Used in last search")} · {names()}
          </Line>
        )}
      </Show>
      <scrollbox
        ref={providers.setScroll}
        focusable
        focused={!state.providerModalOpen() && !state.navigation.menuOpen()}
        flexGrow={1}
        minHeight={0}
      >
        <box width="100%" flexDirection="column" gap={1}>
          <For each={layout.providerRows()}>
            {(row) => (
              <box
                flexDirection="row"
                gap={layoutLimits.providerGridGap}
                flexShrink={0}
              >
                <For each={row}>
                  {({ id, description }) => (
                    <ProviderCard
                      {...providers.card(id, description)}
                      width={layout.providerCardWidth()}
                      roomy={layout.roomyProviderCards()}
                    />
                  )}
                </For>
              </box>
            )}
          </For>
        </box>
      </scrollbox>
    </box>
  )
}
