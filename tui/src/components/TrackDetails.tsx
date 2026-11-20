import { Show } from "solid-js"
import { colors } from "../constants/tui"
import { singleLine } from "../core"
import { duration } from "../format"
import type { TrackDetailsProps } from "../types/tui"

export function TrackDetails(props: TrackDetailsProps) {
  return <>
    <text fg={colors.accent} selectable={false}><strong>{singleLine(props.track.title)}</strong></text>
    <text fg={colors.text} selectable={false}>{singleLine(props.track.artist)}</text>
    <Show when={props.track.album}>{(album) => <text fg={colors.muted}>Album  {singleLine(album())}</text>}</Show>
    <Show when={props.track.genre}>{(genre) => <text fg={colors.muted}>Genre  {singleLine(genre())}</text>}</Show>
    <Show when={props.track.duration !== undefined}><text fg={colors.muted}>Time   {duration(props.track.duration)}</text></Show>
  </>
}
