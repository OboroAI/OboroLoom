import { Show } from "solid-js"
import { colors } from "../constants/tui"
import type { TrackDetailsProps } from "../types/tui"

export function TrackDetails(props: TrackDetailsProps) {
  return (
    <>
      <text fg={colors.accent} selectable={false}>
        <strong>{props.track.title}</strong>
      </text>
      <text fg={colors.text} selectable={false}>
        {props.track.artist}
      </text>

      <Show when={props.track.album}>
        {(album) => <text fg={colors.muted}>{album()}</text>}
      </Show>
      <Show when={props.track.genre}>
        {(genre) => <text fg={colors.muted}>{genre()}</text>}
      </Show>
      <Show when={props.track.duration}>
        {(time) => <text fg={colors.muted}>{time()}</text>}
      </Show>
    </>
  )
}
