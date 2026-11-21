import { Show } from "solid-js"
import { colors } from "../constants/tui"
import type { TrackMetadataProps } from "../types/music-view"

export function TrackDetails(props: TrackMetadataProps) {
  return <box flexShrink={0}>
    <text fg={colors.text} selectable={false}><strong>{props.track.title}</strong></text>
    <Show when={props.track.artist && props.track.artist !== props.track.title}>
      <text fg={colors.accent} selectable={false}>{props.track.artist}</text>
    </Show>
    <box marginTop={1} flexShrink={0}>
      <Show when={props.track.album}>{album =>
        <text fg={colors.muted}>{props.t("Album")}  <span style={{ fg: colors.text }}>{album()}</span></text>
      }</Show>
      <Show when={props.track.genre}>{genre =>
        <text fg={colors.muted}>{props.t("Genre")}  <span style={{ fg: colors.text }}>{genre()}</span></text>
      }</Show>
      <Show when={props.track.duration}>{time =>
        <text fg={colors.muted}>{props.t("Time")}   <span style={{ fg: colors.text }}>{time()}</span></text>
      }</Show>
    </box>
  </box>
}
