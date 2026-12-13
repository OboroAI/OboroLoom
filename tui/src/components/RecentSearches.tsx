import { For } from "solid-js"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import type { StateProps } from "../types/tui"
import { CardFrame } from "./CardFrame"
import { Button, Line } from "./controls"

export function RecentSearches({ state }: StateProps) {
  const { discoveryStart, actions, t } = state
  const size = state.layout.search
  return (
    <CardFrame
      id="recent-searches"
      width={size.cardWidth()}
      title={t("Recent searches")}
      selected={!state.editing()}
      roomy={size.roomy()}
    >
      <box marginTop={size.bodyGap()}>
        <For each={discoveryStart.recent()}>
          {(entry, index) => (
            <box flexDirection="row" gap={1} height={1}>
              <Line
                grow
                color={
                  discoveryStart.index() === index()
                    ? colors.accent
                    : colors.text
                }
                onMouseDown={onLeftClick(() => actions.replay(entry.request))}
              >
                {entry.title}
              </Line>
              <Line color={colors.muted}>{entry.count}</Line>
              <Button
                label={t("Replay")}
                active={!state.editing() && discoveryStart.index() === index()}
                hoverable
                action={() => actions.replay(entry.request)}
              />
            </box>
          )}
        </For>
      </box>
    </CardFrame>
  )
}
