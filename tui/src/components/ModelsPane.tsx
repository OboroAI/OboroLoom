import { For, Show } from "solid-js"
import { colors, layout as layoutLimits } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button, Line } from "./controls"
import { ModelRuntime } from "./ModelRuntime"
import { ModelLastSearch } from "./ModelLastSearch"
import { SettingsCard } from "./SettingsCard"

export function ModelsPane({ state }: StateProps) {
  const { layout, models, setup, t } = state

  return (
    <box
      flexGrow={1}
      minHeight={0}
      paddingX={1}
      paddingTop={layout.infoPadding()}
      gap={layout.infoPadding()}
    >
      <box
        flexDirection="row"
        flexWrap="wrap"
        columnGap={2}
        rowGap={layout.infoPadding()}
        flexShrink={0}
      >
        <Show when={layout.showModelSummary()}>
          <Line>
            {t("Mode")} · {t(setup.modelLabel() ?? "")}
          </Line>
        </Show>
        <Button
          label={t(layout.modelDepthLabel(setup.depthLabel()))}
          action={setup.cycleDepth}
          disabled={!models.canSelect()}
          hoverable
        />
        <Button
          label={t(layout.modelRuntimeLabel())}
          action={state.openRuntime}
          disabled={!models.canSelect()}
          hoverable
        />
      </box>
      <Show when={setup.error()}>
        {(error) => (
          <text fg={colors.error} wrapMode="word" flexShrink={0} maxHeight={2}>
            {t(error())}
          </text>
        )}
      </Show>
      <scrollbox
        ref={models.setScroll}
        focusable
        focused={!state.navigation.menuOpen() && !state.modalOpen()}
        flexGrow={1}
        minHeight={0}
      >
        <box width="100%" gap={1}>
          <For each={layout.modelRows()}>
            {(row) => (
              <box
                flexDirection="row"
                gap={layoutLimits.providerGridGap}
                flexShrink={0}
              >
                <For each={row}>
                  {(definition) => (
                    <SettingsCard
                      {...models.card(definition)}
                      width={layout.modelCardWidth()}
                      roomy={layout.roomyModelCards()}
                    />
                  )}
                </For>
              </box>
            )}
          </For>
          <ModelRuntime state={state} />
          <ModelLastSearch state={state} />
        </box>
      </scrollbox>
    </box>
  )
}
