import { Show } from "solid-js"
import { colors } from "../constants/tui"
import { duration, singleLine } from "../format"
import { onLeftClick } from "../state/pointer"
import type { TrackRowProps } from "../types/tui"
import { Line } from "./controls"

export function TrackRow(props: TrackRowProps) {
  return (
    <box
      height={1}
      flexShrink={0}
      paddingRight={1}
      flexDirection="row"
      columnGap={1}
      overflow="hidden"
      backgroundColor={props.active ? colors.fieldFocus : undefined}
      onMouseDown={onLeftClick(() => props.select())}
    >
      <Line width={1} color={colors.accent}>
        {props.active ? "▸" : " "}
      </Line>
      <Line grow color={props.active ? colors.accent : colors.text}>
        {singleLine(props.track.title)}
      </Line>
      <Show when={props.showArtist}>
        <Line grow color={props.active ? colors.text : colors.muted}>
          {singleLine(props.track.artist)}
        </Line>
      </Show>
      <Show when={props.showTime}>
        <Line width={6} color={colors.muted}>
          {duration(props.track.duration).padStart(6)}
        </Line>
      </Show>
      <Show when={props.showCount}>
        <Line width={6} color={colors.muted}>
          {String(props.track.count ?? "—").padStart(6)}
        </Line>
      </Show>
    </box>
  )
}
