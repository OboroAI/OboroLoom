import { Show } from "solid-js"
import { colors } from "../constants/tui"
import { duration, singleLine } from "../format"
import { onLeftClick } from "../state/pointer"
import type { MusicRowProps } from "../types/music-view"
import { Line } from "./controls"

export function TrackRow(props: MusicRowProps) {
  return <box height={1} flexShrink={0} paddingX={1} flexDirection="row" overflow="hidden"
    backgroundColor={props.active ? colors.selection : colors.background}
    onMouseDown={onLeftClick(() => props.select())}>
    <Line width={2} color={colors.accent}>{props.active ? "›" : " "}</Line>
    <Show when={props.showDuration}><Line width={4} color={colors.muted}>{props.number}</Line></Show>
    <Line grow color={props.active ? colors.accent : colors.text}>{singleLine(props.track.title)}</Line>
    <Show when={props.showArtist && (!props.group || props.track.artist !== props.track.title)}>
      <Line grow color={colors.muted}>{singleLine(props.track.artist)}</Line>
    </Show>
    <Show when={props.showDuration && !props.group}>
      <Line width={6} color={colors.muted}>{duration(props.track.duration)}</Line>
    </Show>
    <Show when={props.group && props.track.count !== undefined}>
      <Line color={colors.muted}>{props.track.count}</Line>
    </Show>
  </box>
}
