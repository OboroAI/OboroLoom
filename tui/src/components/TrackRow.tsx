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
      paddingX={1}
      flexDirection="row"
      overflow="hidden"
      backgroundColor={props.active ? colors.panel : colors.background}
      onMouseDown={onLeftClick(() => props.select())}
    >
      <Line width={2} color={colors.accent}>
        {props.active ? "▎" : " "}
      </Line>

      <Line grow color={props.active ? colors.accent : colors.text}>
        {singleLine(props.track.title)}
      </Line>
      <Show when={props.showArtist}>
        <Line grow color={colors.muted}>
          {singleLine(props.track.artist)}
        </Line>
      </Show>

      <Show when={props.showDuration}>
        <Line width={6} color={colors.muted}>
          {duration(props.track.duration)}
        </Line>
      </Show>
    </box>
  )
}
