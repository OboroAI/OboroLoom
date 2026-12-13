import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import type { TrackDetailsProps } from "../types/tui"
import { CardFrame } from "./CardFrame"
import { Button, Line } from "./controls"
import { SearchResultActions } from "./SearchResultActions"

export function TrackDetails(props: TrackDetailsProps) {
  const { state } = props
  const size = state.layout.search
  return (
    <CardFrame
      id="track-details"
      width={props.width}
      title={props.track.title}
      wrapTitle
      statusLabel={props.track.badge}
      statusColor={colors.accent}
      roomy={size.roomy()}
    >
      <Show when={props.track.artist}>
        <text fg={colors.accent} wrapMode="word" selectable={false}>
          {props.track.artist}
        </text>
      </Show>
      <Show when={props.track.fields.length}>
        <box marginTop={size.bodyGap()}>
          <For each={props.track.fields}>
            {(field) => (
              <box flexDirection="row" gap={1}>
                <Line width={6} color={colors.muted}>
                  {field.label}
                </Line>
                <text
                  fg={colors.text}
                  wrapMode="word"
                  flexGrow={1}
                  flexBasis={0}
                  minWidth={0}
                >
                  {field.value}
                </text>
              </box>
            )}
          </For>
        </box>
      </Show>
      <Show when={state.hasTrack() && state.overlay() !== "track"}>
        <box marginTop={size.bodyGap()} gap={size.bodyGap()}>
          <box flexDirection="row" gap={1}>
            <Show when={props.track.playLabel}>
              {(label) => (
                <Button
                  label={state.t(label())}
                  action={() => state.actions.play()}
                  fill
                  active
                  hoverable
                />
              )}
            </Show>
            <Button
              label={state.t("Credits")}
              action={state.actions.enrich}
              fill
              hoverable
            />
          </box>
          <box flexDirection="row" flexWrap="wrap" columnGap={1}>
            <SearchResultActions state={state} />
          </box>
        </box>
      </Show>
    </CardFrame>
  )
}
